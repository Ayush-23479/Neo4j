# Deploy GlassRail on Render (Blueprint)

`render.yaml` in the repo root defines two Docker web services on the Free plan:

| Service | What it is | Built from |
|---|---|---|
| `glassrail` | The React app behind nginx. This is the URL you open. | `frontend/Dockerfile.render` |
| `glassrail-api` | FastAPI with Relate embedded, single-file store | `backend/Dockerfile.render` (context: repo root) |

Docker Compose and CI keep using `backend/Dockerfile` and `frontend/Dockerfile`. The Render files
only differ where Render does: no volume mounts, so the graph schema, the queries and
`data/graph.rl` are copied into the backend image, and nginx proxies `/api` to the backend's
public HTTPS address, because free web services can't receive private-network traffic.

## Steps

1. Make sure `render.yaml` is on `main` on GitHub.
2. In the [Render Dashboard](https://dashboard.render.com), click **New**, then **Blueprint**.
3. Connect GitHub and pick the `GlassRail` repo, branch `main`. Render reads `render.yaml`.
4. Render asks for the values marked `sync: false`:
   - `ANALYST_PASSWORD`: the analyst login (can release and reject). Use 10+ characters.
   - `ADMIN_PASSWORD`: the admin login. Use 10+ characters.
   `JWT_SECRET` is generated for you.
5. Click **Apply**. The first build takes a few minutes per service.
6. Open the `glassrail` service and click its URL (for example `https://glassrail.onrender.com`).
   Sign in as `analyst` with the password from step 4.

The frontend finds the backend through `BACKEND_HOST`, set in `render.yaml` to`nglassrail-api.onrender.com`. Render can't chain a reference to another service's hostname, so`nthe value is fixed. If Render gives the backend a different URL because the name is taken,`nchange `BACKEND_HOST` on the `glassrail` service to that hostname and redeploy.

## If something fails

| Symptom | Fix |
|---|---|
| The app loads but every API call fails | `BACKEND_HOST` does not match the backend's real URL. In `glassrail` > Environment, set it to the backend's hostname (no `https://`, no slash) and redeploy. |
| Login says "Wrong username or password" for `analyst-demo` | Expected. Demo passwords only work with `DEMO_MODE=local`. Use the passwords from step 4. |
| First page load takes about a minute | Free services spin down after 15 idle minutes. Both services wake on the next request. |
| The backend logs `JWT_SECRET must be at least 32 characters` | Set a longer `JWT_SECRET` on `glassrail-api`. The generated value is long enough. |

## What to know about the Free plan

- **The graph resets.** Free services have no persistent disk. Every deploy, restart and
  spin-down starts again from the committed `data/graph.rl`, so screened decisions and reviews
  disappear. For a demo this means judges always start from the clean seeded graph.
- **To keep data:** switch `glassrail-api` to a paid plan and add a disk in `render.yaml`:

  ```yaml
      plan: starter
      disk:
        name: graph
        mountPath: /app/data
        sizeGB: 1
  ```

  On start the backend copies the committed store to `/app/data/graph.rl` only if no store is
  there yet, so later restarts keep the data. Not yet tested: whether the disk is writable for
  the container's non-root user (uid 10001).
- **The backend URL is public too.** Every route still needs a token, and ingest needs the admin
  role because `DEMO_MODE` is not `local`. nginx's rate limits only apply to traffic through the
  frontend. The backend's own limits key on the `X-Real-IP` header, which a direct caller can set.
- **PayPal:** only the sandbox URL is accepted. Real webhooks need the PayPal sandbox values
  (`PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`) added to `glassrail-api`.
