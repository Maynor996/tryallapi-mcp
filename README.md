# tryallapi-mcp

MCP server for **[TryAllAPI](https://tryallapi.com)** — call **300+ AI models** (GPT, Claude, Gemini, DeepSeek, Qwen, GLM, image models and more) with **one OpenAI-compatible API key**, from Claude Desktop, Cursor, Cline, or any MCP client.

Pay-as-you-go from $1, no monthly fee, balance never expires. One base URL — `https://tryallapi.com/v1` — switching models is just changing the model name.

## Tools

| Tool | What it does | API key needed |
| --- | --- | --- |
| `list_models` | Live model catalog with pricing, filterable by keyword/category | No |
| `chat` | Chat with any LLM (GPT, Claude, Gemini, DeepSeek, …) | Yes |
| `generate_image` | Text-to-image with GPT Image, Gemini Image / Nano Banana and other image models | Yes |
| `embed` | Text embeddings | Yes |
| `get_balance` | Remaining quota on your API key | Yes |

## Get an API key

1. Sign up at [tryallapi.com](https://tryallapi.com)
2. Top up from $1 (pay-as-you-go, balance never expires)
3. Create a token in the console and copy it

## Install

### Claude Desktop / Cursor / Cline / any MCP client

```json
{
  "mcpServers": {
    "tryallapi": {
      "command": "npx",
      "args": ["-y", "tryallapi-mcp"],
      "env": {
        "TRYALLAPI_API_KEY": "sk-your-key-here"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add tryallapi -e TRYALLAPI_API_KEY=sk-your-key-here -- npx -y tryallapi-mcp
```

### Docker

```bash
docker build -t tryallapi-mcp .
docker run -i --rm -e TRYALLAPI_API_KEY=sk-your-key-here tryallapi-mcp
```

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `TRYALLAPI_API_KEY` | For paid tools | API key from the [tryallapi.com](https://tryallapi.com) console. `list_models` works without it. |
| `TRYALLAPI_BASE_URL` | No | Override the API base (default `https://tryallapi.com/v1`). |

## Why TryAllAPI

- **One key, 300+ models** — OpenAI, Anthropic, Google, DeepSeek, Alibaba, Zhipu and more behind a single OpenAI-compatible endpoint
- **Transparent pay-as-you-go pricing** — from $1 top-up, no subscription, balance never expires, live prices at [tryallapi.com/pricing](https://tryallapi.com/pricing)
- **Drop-in OpenAI compatibility** — point any OpenAI SDK at `https://tryallapi.com/v1` and change only the model name
- Docs: [docs.tryallapi.com](https://docs.tryallapi.com)

## License

MIT
