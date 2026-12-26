import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fixture } from './fixture.mjs'

const options = { skip: !process.env.TEST_DATABASE_URL }

test('030 preserves policies and grants publish once only for existing Direct writers', options, async t => {
  const { editor, project, send, db } = await fixture(t, 29)
  const other = await send(editor, 'POST', '/projects', { name: 'Other' }, 201)
  await db.query("UPDATE projects SET ai_policy='read-only' WHERE id=$1", [other.id])
  const { user } = await send(editor, 'GET', '/auth/get-session')
  for (const scope of ['read', 'write']) {
    const id = randomUUID()
    await db.query(`INSERT INTO personal_access_tokens(id,user_id,name,digest,expires_at)
      VALUES ($1,$2,$3,$4,now()+interval '1 day')`, [id,user.id,scope,Buffer.alloc(32,scope.length)])
    await db.query('INSERT INTO personal_token_projects(token_id,project_id,scope) SELECT $1,id,$2 FROM projects', [id,scope])
  }
  await db.query(await readFile(new URL('../migrations/030_project_publish_grants.sql', import.meta.url),'utf8'))
  const grants = async () => (await db.query('SELECT project_id,scope FROM personal_token_projects WHERE publish')).rows
  assert.deepEqual(await grants(), [{ project_id: project.id, scope: 'write' }])
  assert.deepEqual((await db.query('SELECT ai_policy FROM projects ORDER BY name')).rows.map(p => p.ai_policy), ['read-only','direct'])
  await db.query("UPDATE projects SET ai_policy='disabled'")
  assert.deepEqual(await grants(), [{ project_id: project.id, scope: 'write' }])
})

test('preview and publishing are independent of project and document AI access', options, async t => {
  const { editor, viewer, root, project, send, db } = await fixture(t)
  const policy = root + '/ai-policy'
  assert.equal((await send(editor,'GET',policy)).policy, 'read-only')
  const url = root + '/repositories/' + randomUUID() + '/sources'
  const issue = (scope, publish, cookie=editor, status=201) => send(cookie, 'POST', '/personal-access-tokens',
    { name: 'Test', projects: [{ projectId: project.id, scope, publish }] }, status)
  await issue('read', true, viewer, 403)
  const publisher = await issue('none',true)
  const writer = await issue('write',false)
  const call = (token, method, path, data, status=200) => send('',method,path,data,status,'Bearer '+token.secret)
  const file = { path:'docs/test.md', markdown:'# Original', state:'synced', expected:null, workingTree:false }
  const {documentId} = await call(publisher,'PUT',url,file)
  await call(publisher,'GET',root,undefined,403)
  await send(editor,'PATCH',policy,{documentId,policy:'read-only'},204)
  for (const mode of ['direct','disabled','read-only']) {
    await send(editor,'PATCH',policy,{policy:mode},204)
    const preview = await call(writer,'GET',url)
    assert.equal(preview.canPublish,false)
    assert.equal((await call(publisher,'GET',url)).canPublish,true)
    assert.deepEqual(Object.keys(preview.sources[0]).sort(),['gitHash','path','publishedHash','state'])
    const {path,gitHash,publishedHash,state} = preview.sources[0]
    const change = {...file, markdown:'# '+mode, expected:{path,gitHash,publishedHash,state}}
    await call(writer,'PUT',url,change,403)
    await call(publisher,'PUT',url,change)
    if (mode === 'disabled') {
      const doc = root+'/documents/'+documentId
      await call(writer,'POST',root+'/search',{query:'test'},403)
      for (const path of [root,doc+'/outline',doc+'/content',doc+'/passage?from=1&to=2']) {
        await call(writer,'GET',path,undefined,403)
      }
      await send(editor,'GET',doc+'/passage?from=1&to=2',undefined,403)
      await send(editor,'GET',doc+'/content')
    }
  }
  await db.query("UPDATE project_access_grants SET role='view' WHERE project_id=$1",[project.id])
  assert.equal((await call(publisher,'GET',url)).canPublish,false)
  await call(publisher,'PUT',url,file,403)
  await send(editor,'DELETE','/personal-access-tokens/'+publisher.id,undefined,204)
  await call(publisher,'GET',url,undefined,401)
})
