# React Task Agent MVP

A full-stack React application has been added beside the existing Python SDK.
It includes a React interface, Node/Express API, SQLite persistence, task states,
execution logs, and a human approval flow.

## Run locally

```sh
npm install
cp package.app.json package.json
npm run dev
```

Open `http://127.0.0.1:5173`.

Set `GEMINI_API_KEY` to enable real Gemini planning:

```sh
export GEMINI_API_KEY="your_api_key_here"
```

The SQLite database is created at `data/app.sqlite` by default. Override it with:

```sh
DATA_DIR=/absolute/path/to/data
```

The server runs at `http://127.0.0.1:3001` and the Vite UI proxies `/api` requests.
