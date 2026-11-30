// Thin wrapper around the GitHub Contents API. Each read or write is one
// commit-worthy API call — no local clone, no git binary. See
// docs/editor/tech-stack.md.

function b64EncodeUtf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64DecodeUtf8(b64) {
  const binary = atob(b64.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

class GitHubClient {
  constructor(token, owner, repo, branch) {
    this.token = token;
    this.owner = owner;
    this.repo = repo;
    this.branch = branch;
  }

  async #request(path, options = {}) {
    const res = await fetch(`https://api.github.com/repos/${this.owner}/${this.repo}/${path}`, {
      ...options,
      // GitHub's contents API is cacheable for 60s; a cached GET hands back
      // a stale sha and the next save 409s against our own last commit.
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/vnd.github+json",
        ...options.headers,
      },
    });
    return res;
  }

  // Returns { text, sha } for a file, or null if it doesn't exist on this branch.
  async getFile(path) {
    const res = await this.#request(`contents/${path}?ref=${this.branch}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await githubError(res);
    const data = await res.json();
    return { text: b64DecodeUtf8(data.content), sha: data.sha };
  }

  // Creates or updates a file — this call itself is the commit. Omit `sha`
  // when creating a new file; pass the `sha` from getFile() when updating one.
  async putFile(path, text, sha, message) {
    return this.#putContent(path, b64EncodeUtf8(text), sha, message);
  }

  // Same as putFile, but for content that's already base64 (e.g. straight off
  // FileReader.readAsDataURL, prefix stripped) — skips the UTF-8 text encoding
  // putFile does, which would corrupt binary data like an image.
  async putBinaryFile(path, base64Content, sha, message) {
    return this.#putContent(path, base64Content, sha, message);
  }

  async #putContent(path, base64Content, sha, message) {
    const res = await this.#request(`contents/${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        content: base64Content,
        branch: this.branch,
        ...(sha ? { sha } : {}),
      }),
    });
    if (!res.ok) throw await githubError(res);
    return res.json();
  }

  // Lists a directory's entries ({ name, path, sha, size, download_url }), or
  // [] if the folder doesn't exist yet — an empty assets/ folder in a fresh
  // fork isn't an error, the first upload creates it.
  async listDir(path) {
    const res = await this.#request(`contents/${path}?ref=${this.branch}`);
    if (res.status === 404) return [];
    if (!res.ok) throw await githubError(res);
    return res.json();
  }

  // Pulls the latest Club-Site template into this fork — the API version of
  // GitHub's "Sync fork" button. Resolves to GitHub's reply ({ merge_type:
  // "fast-forward" | "merge" | "none", message }). Errors carry a `kind`
  // ("conflict", "cant-sync", "permission", "other") so the UI can explain
  // them; githubError() isn't used since its 409 text is about saves.
  async mergeUpstream() {
    const res = await this.#request("merge-upstream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branch: this.branch }),
    });
    if (res.ok) return res.json();
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* ignore */ }
    const kind = res.status === 409 ? "conflict"
      : res.status === 422 ? "cant-sync"
      : [401, 403, 404].includes(res.status) ? "permission"
      : "other";
    const err = new Error(detail || `GitHub API error ${res.status}`);
    err.kind = kind;
    err.status = res.status;
    throw err;
  }

  // Deletes a file — this call itself is the commit.
  async deleteFile(path, sha, message) {
    const res = await this.#request(`contents/${path}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, sha, branch: this.branch }),
    });
    if (!res.ok) throw await githubError(res);
    return res.json();
  }
}

async function githubError(res) {
  let detail = "";
  try { detail = (await res.json()).message; } catch { /* ignore */ }
  if (res.status === 401 || res.status === 403) {
    return new Error(`GitHub rejected the token (${res.status}). Check it has Contents read/write on this repo.`);
  }
  if (res.status === 409) {
    const err = new Error("The file kept changing while saving — try again.");
    err.status = 409;
    return err;
  }
  return new Error(`GitHub API error ${res.status}${detail ? `: ${detail}` : ""}`);
}
