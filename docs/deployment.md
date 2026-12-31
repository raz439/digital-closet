# Deployment

How the app runs on the university VM, for the people who manage it.

## Deploying to the VM

The app runs on the university VM at https://armoire.cis.bgu.ac.il. Only port 443 is
open to the internet; logging in to the VM needs the BGU VPN. The repository is public,
so the VM's address and user name are not written here; ask Itay or Raz for them.

- `docker-compose.prod.yml` adds production settings on top of `docker-compose.yml`:
  Caddy is built from `frontend/Dockerfile`, so it also serves the website, and it
  listens on port 443 with `Caddyfile.prod`.
- Caddy gets and renews the HTTPS certificate itself, through the TLS-ALPN challenge on
  port 443. The certificate is kept in the `caddy_data` volume.
- The VM's settings and secrets are in `~/armoire/.env` on the VM. They are made on the
  VM and never committed. A new required setting in `.env.example` must be added there
  too before deploying.
- Every merge to `main` deploys by itself. Every minute the VM runs
  `scripts/auto-deploy.sh` from its own clone, `~/armoire/digital-closet`. When `main` has
  a new commit, it runs `scripts/deploy.sh`, which rebuilds the images and restarts what
  changed; the database and photos stay in their volumes. A failed deploy is tried again
  after 15 minutes, or as soon as there is a newer commit.
- A deploy waits until the workers have finished the photos they are on, for up to 10
  minutes. The old site stays up meanwhile, and new photos wait in the queue.
- https://armoire.cis.bgu.ac.il/version.txt shows the commit that is live. If it isn't
  your merge after a few minutes, the reason is in `~/armoire/deploy.log` on the VM.
  GitHub Actions can't check this: its computers can't reach the site.
- To deploy without a new commit, for example after changing `~/armoire/.env`, run
  `bash ~/armoire/digital-closet/scripts/auto-deploy.sh now` on the VM.
- **Never connect a self-hosted GitHub runner to this repository.** It is public, so a
  stranger's pull request could run commands on the VM. The VM only reads from GitHub.
- The photo pipeline is off (made-up drafts) until `~/armoire/.env` turns it on; see
  [Turning on the photo pipeline](#turning-on-the-photo-pipeline).
- To try the deployed app over the VPN without the public name, open an SSH tunnel with
  `ssh -L 8443:127.0.0.1:8080 USER@VM_ADDRESS` and go to http://localhost:8443.

The VM's setup for deploys, done once:

```bash
git clone https://github.com/raz439/digital-closet ~/armoire/digital-closet
bash ~/armoire/digital-closet/scripts/auto-deploy.sh now
```

Then this line, added with `crontab -e`:

```bash
* * * * * bash $HOME/armoire/digital-closet/scripts/auto-deploy.sh >> $HOME/armoire/deploy.log 2>&1
```

## Turning on the photo pipeline

The VM has no GPU, so the `garments` container runs the
[garment extraction service](../ml/garment_extraction/README.md#hosted-mode) in its hosted
mode. Add these lines to `~/armoire/.env` on the VM, replacing any that are already there,
and [deploy again](#deploying-to-the-vm) with `auto-deploy.sh now`:

```sh
COMPOSE_PROFILES=garments
PIPELINE_ADAPTER=stages
PHOTO_UPLOAD_EMAILS=the-team's-emails-with-commas-between-them
SEGMENTATION_STAGE=service
SEGMENTATION_URL=http://garments:8002
ROBOFLOW_API_KEY=the-roboflow-key
CATALOG_STAGE=openrouter
OPENROUTER_API_KEY=the-openrouter-key
ATTRIBUTES_STAGE=ollama
OLLAMA_URL=the-faculty-server-address
OLLAMA_VERIFY_TLS=false
```

- `PHOTO_UPLOAD_EMAILS` keeps the pipeline to these accounts. Without it, anyone who signs
  up can spend the credit. Emails are not verified, so list only ones that already have an
  account.
- **Privacy:** the whole photo, including the face, goes to Roboflow and to the faculty
  Ollama server. Read the hosted mode's privacy note first.
- Each garment costs about $0.04 on OpenRouter. With `CATALOG_STAGE=fake` the drafts show
  the cut-outs instead, for free.
- A missing key stops the deploy with an unhealthy container. To turn everything off
  again, set `COMPOSE_PROFILES=` and `PIPELINE_ADAPTER=fake`, and run `auto-deploy.sh now`.
- Three workers process photos at the same time, one photo each. `WORKER_COUNT` in
  `~/armoire/.env` changes that. More workers wait longer for each other at the shared
  Ollama server, which by default answers one question at a time.
- To see what happened to a photo, run `docker logs --tail 50 digital-closet-worker-1` (or
  `-2`, `-3`) or `docker logs --tail 50 digital-closet-garments-1` on the VM.

## Backups

`scripts/backup.sh` runs on the VM every night at 03:00 (Israel time) from the
VM user's crontab. Each night gets a folder in `~/armoire/backups`, named by date,
with a full copy of the database (`database.dump`) and a snapshot of the photos
(`photos/`). Photos never change once saved, so a photo already in the previous
night's snapshot is hard-linked rather than copied, and the photos take about one
copy's worth of disk however many nights are kept. The newest 2 nights are kept.
The backups are on the VM's own disk, so they protect against mistakes and bad
updates, not against losing the VM. The log is `~/armoire/backup.log`.

The crontab line, added once with `crontab -e`:

```bash
0 3 * * * bash $HOME/armoire/digital-closet/scripts/backup.sh >> $HOME/armoire/backup.log 2>&1
```

To restore a night, replace `NIGHT` with its folder name. This replaces the live
data, so stop the site first with `docker stop digital-closet-caddy-1`, and run
`auto-deploy.sh now` afterwards to start it again.

```bash
docker exec -i digital-closet-db-1 sh -c 'pg_restore --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --clean --if-exists --no-owner' < ~/armoire/backups/NIGHT/database.dump
```

```bash
docker run --rm --entrypoint sh -v digital-closet_media_data:/data/media -v ~/armoire/backups/NIGHT/photos:/from:ro digital-closet-backend:local -c 'cp -a /from/. /data/media/'
```
