# Armoire

Armoire is a digital closet, inspired by the wardrobe computer in *Clueless*. Photograph
your clothes, and it cuts out each garment, makes a clean catalog image of it and fills in
its details. Then you can browse your closet, build outfits and plan what to wear.

It runs at https://armoire.cis.bgu.ac.il.

This is the final project of four B.Sc. students in Data Science and Engineering. The
academic project and this repository are called Digital Closet; the app is called Armoire.

## What you can do

- **Add clothes from a photo:** one item, an item on a hanger or a whole outfit. Every
  garment becomes a draft that you check, correct and approve before it is saved.
- **Add a piece by hand,** with AI suggestions for its details.
- **Browse your closet:** search, filter by category, color and more, mark favorites, and
  archive what you don't wear now.
- **Build and save outfits** from your own clothes, and plan them on a calendar.
- **Get outfit ideas** around a piece you choose, for the occasion and the weather.

On the live site, anyone can sign up. Adding clothes from a photo is limited to the team
for now, because every catalog image costs money.

## How a photo becomes clothes in the closet

1. **Find and cut out.** A vision model (an AI model that reads images) lists the garments
   in the photo, and SAM 3 marks the outline of each one.
2. **Make a catalog image.** Seedream 5.5 turns each cut-out into a clean product photo.
3. **Fill in the details.** The vision model reads the type, colors, style, season and
   details such as fit and pattern.
4. **Review.** The user corrects and approves each draft. AI answers are only suggestions.

The work runs in the background, so the site stays usable. The vision model runs on a
university server, SAM 3 on Roboflow and Seedream on OpenRouter. The whole photo is sent to
the first two.

## How it is built

| Part | Built with |
| --- | --- |
| Website | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI, SQLModel, and a separate worker that processes the photos |
| Data | PostgreSQL, and private image files served through short-lived links |
| AI | The photo pipeline above, and our own category and color models in `ml/` |
| Hosting | A university server with Docker Compose and Caddy; every merge to `main` deploys itself |

## Run it on your computer

You need Docker, Node.js 24 and Git.

1. Clone the repository and create your settings file:

   ```sh
   git clone https://github.com/raz439/digital-closet
   cd digital-closet
   cp .env.example .env
   ```

2. In `.env`, replace the three `replace-with-...` values with your own random ones.
3. Start the backend:

   ```sh
   docker compose up --build -d --wait
   ```

4. Start the website, then sign up at http://localhost:5173:

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

On your computer, photos give a made-up draft until you connect the AI services. The
[setup guide](docs/setup.md) covers that, Windows, every setting and the local ML server.

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/setup.md](docs/setup.md) | Full setup, environment variables and the ML server |
| [docs/deployment.md](docs/deployment.md) | Running the app on the server, the photo pipeline settings and backups |
| [docs/api-contract.md](docs/api-contract.md) | The backend routes and their answers |
| [backend/README.md](backend/README.md) | The backend's folders and database migrations |
| [ml/README.md](ml/README.md) | Our datasets, models and experiments |
| [ml/garment_extraction/README.md](ml/garment_extraction/README.md) | The service that finds and cuts out garments |
| [AGENTS.md](AGENTS.md) | Repository map, commands, team rules and the checks before a pull request |

## Status

The closet, the photo pipeline, saved outfits and the calendar work today. Next semester
adds a recommendation system and a chat that suggests outfits from your own closet.
