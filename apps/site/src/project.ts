export const repository = 'https://github.com/akm-2112/DocEnv'
export const roadmap = import.meta.env.PUBLIC_ROADMAP_AVAILABLE === 'true'
  ? repository + '/blob/main/ROADMAP.md'
  : undefined
