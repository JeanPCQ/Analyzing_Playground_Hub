# Cloudflare portfolio assistant

The Worker reads the live GitHub Pages homepage, `index.html`, and extracts its introduction, project cards, Work Highlights, and contact cards. Maintain those facts in `index.html`; no separate data file is needed. After GitHub Pages publishes an edit, the Worker picks it up within 10 minutes.

## Deploy the Worker

1. Make sure GitHub Pages is already showing the latest `index.html` content you want the assistant to use.
2. In the Cloudflare dashboard, open the existing portfolio assistant Worker and replace its code with [`portfolio-assistant-worker.js`](./portfolio-assistant-worker.js), then deploy it once.
3. Keep the existing Workers AI binding named `AI`.
4. In Worker settings, set the text variable `ALLOWED_ORIGIN` to `https://jeanpcq.github.io`.
5. Keep the existing `data-endpoint` on the chat widget pointed at the deployed Worker URL.

For routine content updates, edit `index.html` and publish through GitHub Pages; no Worker code change or separate data-file update is needed. No GitHub token or Workers AI API key is needed. The extraction uses the existing `project-card`, `story-card`, and `contact-card` classes, so keep those classes in place.
