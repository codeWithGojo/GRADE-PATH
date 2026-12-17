// Which address should students type? Prefer private LAN/Wi-Fi IPv4 addresses (192.168.x.x, 10.x.x.x,
// 172.16–31.x.x) and skip loopback, link-local and common virtual adapters (VirtualBox, VMware, Docker, WSL).
import { networkInterfaces } from "node:os";

const VIRTUAL = /virtual|vmware|vbox|docker|veth|br-|wsl|hyper-v|vethernet|loopback|tailscale|zerotier/i;

function rank(address) {
  if (/^192\.168\./.test(address)) return 0;
  if (/^10\./.test(address)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
  return 3;
}

/* interfaces: the shape of os.networkInterfaces(). Returns [{ name, address, url }] best first. */
export function lanAddresses(interfaces = networkInterfaces(), port = 3000) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    if (VIRTUAL.test(name)) continue;
    for (const item of list || []) {
      const v4 = item.family === "IPv4" || item.family === 4;
      if (!v4 || item.internal || item.address.startsWith("169.254.")) continue;
      found.push({ name, address: item.address, url: "http://" + item.address + (port === 80 ? "" : ":" + port) });
    }
  }
  return found.sort((a, b) => rank(a.address) - rank(b.address) || a.name.localeCompare(b.name));
}
