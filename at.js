process.loadEnvFile();

const PDS = process.env.AT_PDS;
const HANDLE = process.env.AT_HANDLE;
const PASSWORD = process.env.AT_PASSWORD;
const COLLECTION = process.env.AT_COLLECTION;

const client = await (async () => {
  const login = async () => {
    // Fetch initial access and refresh tokens
    let { accessJwt, refreshJwt } = await fetch(
      `${PDS}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        headers: { "Content-type": "application/json" },
        body: JSON.stringify({
          identifier: HANDLE,
          password: PASSWORD,
        }),
      },
    )
      .then((r) => r.json())
      .catch((e) => {
        console.log(e);
      });

    // Access tokens have a short lifetime, so refresh
    // every two minutes. To get new tokens, use the
    // refresh token as the authentication.
    const refresh = async () => {
      const refreshed = await fetch(
        `${PDS}/xrpc/com.atproto.server.refreshSession`,
        {
          method: "POST",
          headers: {
            "Content-type": "application/json",
            Authorization: `Bearer ${refreshJwt}`,
          },
        },
      )
        .then(async (r) => r.json())
        .catch((e) => {
          console.log(e);
        });

      refreshJwt = refreshed.refreshJwt;
      accessJwt = refreshed.accessJwt;

      setTimeout(refresh, 120_000); // 2 minutes
    };
    setTimeout(refresh, 120_000); // 2 minutes

    return {
      get token() {
        return accessJwt;
      },
    };
  };

  const auth = await login();

  // Wrap fetch so that common bits are covered
  const clientFetch = async (url, method, body) =>
    fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
      .then((response) => {
        if (response.status === 429) {
          // Rate limit exceeded. Let's hold our horses.
          console.log("rate limit hit");

          const resetTime = +response.headers.get("ratelimit-reset");
          const waitTime = resetTime * 1_000 - Date.now();

          return new Promise((resolve) => {
            setTimeout(() => {
              console.log("rate limit lifted");
              resolve(clientFetch(url, method, body));
            }, waitTime + 1_000);
          });
        }
        return response.json();
      })
      .catch((e) => {
        console.log(e);
      });

  return {
    post: async (url, body) => clientFetch(url, "POST", body),
  };
})();

export const create = async (alert) =>
  client
    .post(`${PDS}/xrpc/com.atproto.repo.createRecord`, {
      repo: HANDLE,
      collection: COLLECTION,
      record: alert,
    })
    .then((r) => {
      if (r.error) {
        console.log(r.message);
      }
    });
