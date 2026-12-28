# The `cv/` folder

Drop **your résumé** here as `.pdf`, `.txt` or `.md` and run:

```bash
npm run profile               # uses the newest CV in this folder
npm run profile -- cv/me.pdf  # or point at a specific file
```

The local LLM reads the CV and personalises the whole search: profile, target
positions, keywords, priority locations and LinkedIn queries. Everything lands in
the dashboard **Settings** (or the «Import CV» button there) and stays editable by
hand.

Files in here (except this README) are gitignored: one clone = one person, with
their own LinkedIn session (`data/profile`) and their own database (`data/`).

A sample persona ships with the repo (`example-nora-beltran.md`) so a fresh clone
can try the whole flow with `npm run profile` before dropping a real CV. The
newest file in this folder wins, so your own CV takes over as soon as you add it.
