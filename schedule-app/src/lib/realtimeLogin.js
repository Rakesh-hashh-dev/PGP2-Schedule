const LOGIN_WAIT_MS = 5000;

/** Live channels join with whatever login the socket holds at that moment. The
 *  client is created before Clerk has a session, so the first channels used to
 *  join signed out and miss private updates until the next token refresh (up to
 *  a minute). Fetch the login first, then join. */
export function joinWithLogin(client, hasSession) {
  const open = client.channel.bind(client);
  const wrapped = new WeakSet();
  let pending = null;

  const login = () => pending ??= Promise.race([
    client.realtime.setAuth(),
    new Promise(resolve => setTimeout(resolve, LOGIN_WAIT_MS)),
  ]).catch(() => {}).finally(() => { pending = null; });

  client.channel = (...args) => {
    const channel = open(...args);
    if (wrapped.has(channel)) return channel;
    wrapped.add(channel);
    const join = channel.subscribe.bind(channel);
    channel.subscribe = (...rest) => {
      if (client.realtime.accessTokenValue || !hasSession()) return join(...rest);
      void login().then(() => {
        // The view may have closed while the login was loading.
        if (client.getChannels().includes(channel)) join(...rest);
      });
      return channel;
    };
    return channel;
  };
  return client;
}
