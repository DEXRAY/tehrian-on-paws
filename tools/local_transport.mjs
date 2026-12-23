// Gleiche Schnittstelle wie Trystero. Die Nachrichten gehen über Playwright
// zwischen den Seiten, damit der Test auch ohne WebRTC und Internet läuft.
const rooms = new Map();
let nextId = 0;
export async function localTransport(page) {
  const id = String(++nextId);
  let room;
  await page.exposeFunction('connectPeer', code => {
    if (!rooms.has(code)) rooms.set(code, new Map());
    room = rooms.get(code);
    const others = [...room.keys()];
    room.set(id, page);
    return others;
  });
  await page.exposeFunction('publish', async (name, data, target) => {
    if (name === 'leave') room.delete(id);
    for (const [peerId, peer] of room) {
      if (peerId === id || (target && peerId !== target)) continue;
      await peer.evaluate(msg => window.receive(msg), { id, name, data });
    }
  });
  await page.route('**/vendor/trystero.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      export function joinRoom(options, code) {
        const actions = new Map();
        const room = {
          makeAction(name) {
            const action = { send: (data, opts) => publish(name, data, opts?.target) };
            actions.set(name, action);
            return action;
          },
          leave: () => publish('leave')
        };
        window.receive = ({id, name, data}) => {
          if (name === 'join') room.onPeerJoin(id);
          else if (name === 'leave') room.onPeerLeave(id);
          else actions.get(name).onMessage(data, {peerId: id});
        };
        connectPeer(code).then(ids => {
          publish('join');
          ids.forEach(id => room.onPeerJoin(id));
        });
        return room;
      }`,
  }));
}
