import { BlockList, isIPv6 } from 'node:net'

const privateNetworks = new BlockList()
for (const [network, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  privateNetworks.addSubnet(network, prefix, 'ipv4')
}
privateNetworks.addAddress('::1', 'ipv6')
privateNetworks.addSubnet('fc00::', 7, 'ipv6')

// Trusts the nearest proxies only, and only on a private network. A visitor can
// add addresses to X-Forwarded-For, but always further away than the real one.
export function trustedProxies(hops: number) {
  return (address: string, hop: number) => {
    const plain = address.replace(/^::ffff:(?=\d+\.)/i, '')
    return hop < hops && privateNetworks.check(plain, isIPv6(plain) ? 'ipv6' : 'ipv4')
  }
}
