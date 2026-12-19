# CFJ-Link MCP Server (`cfj-link-mcp-server`)

Public, read-only **Model Context Protocol (MCP)** server for **CFJ-Link eSIM** (operated by CFJ Global LLC).
Allows AI assistants (Claude Desktop, Cursor, ChatGPT, Perplexity, DeepSeek, and any MCP client) to query live travel eSIM data plans, compare pricing, and generate official checkout links with **zero API keys or secrets**.

## Features
- **Live Catalog**: Reads directly from `https://api.cfj-global.com/customer/packages` (67 data eSIM plans across 16 destinations, 5-minute in-memory cache; strictly excludes non-data verification-number items).
- **Zero Auth / Zero PII**: Completely public and read-only.
- **Multilingual Search**: Supports English, Traditional/Simplified Chinese, Vietnamese, and ISO-2 country codes.

## Tools
1. `search_esim_plans`: Search/filter plans by destination, free-text query, max price (USD), min data (GB), validity days, or unlimited data.
2. `get_destination_pricing`: Get all covering plans, lowest/highest price, and official `cfj-global.com` destination URLs for a destination.
3. `compare_plans`: Compare 2–5 plans side-by-side by `package_id` (price USD, $/GB, validity, coverage, checkout URL).
4. `get_checkout_link`: Return the official `cfj-global.com` landing page and `web-app.cfj-global.com` checkout URL.

## Quick Start

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "cfj-link-esim": {
      "command": "npx",
      "args": ["-y", "cfj-link-mcp-server"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "cfj-link-esim": {
      "command": "npx",
      "args": ["-y", "cfj-link-mcp-server"]
    }
  }
}
```

### Local Development & Testing
```bash
npm install
npm run build
npm test
```

## Directory Registration
- **Smithery**: `smithery.yaml` included in repo root.
- **Glama / PulseMCP / Official MCP Registry**: Standard stdio MCP server using `@modelcontextprotocol/sdk`.

## License
MIT © 2026 CFJ Global LLC
