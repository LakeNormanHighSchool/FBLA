// Wires up the three screens: connect, pick a template, edit it.
// See docs/editor/README.md and docs/editor/tech-stack.md.

const STORAGE_KEY = "club-site-editor";

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function save(config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

// Editor is normally reached at https://<owner>.github.io/<repo>/editor/ —
// guess owner/repo from the URL so the connect form starts pre-filled.
function guessOwnerRepo() {
  const hostMatch = location.hostname.match(/^([^.]+)\.github\.io$/);
  const owner = hostMatch ? hostMatch[1] : "";
  const repo = location.pathname.split("/").filter(Boolean)[0] || "";
  return { owner, repo };
}

function showScreen(name) {
  for (const el of document.querySelectorAll("[data-screen]")) {
    el.hidden = el.dataset.screen !== name;
  }
}

// The canonical template repo every club forks from — hardcoded, since it's
// what "an update is available" is measured against. Fetched unauthenticated
// (it's public) so the club's own token is never sent to a third origin.
const UPSTREAM_OWNER = "ice1man";
const UPSTREAM_REPO = "Club-Site";

async function checkForUpdate() {
  const banner = document.getElementById("update-banner");
  try {
    const [local, upstreamRes] = await Promise.all([
      github.getFile("info.json"),
      fetch(`https://raw.githubusercontent.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}/main/info.json`),
    ]);
    const localVersion = local ? JSON.parse(local.text).version : 0;
    const upstream = upstreamRes.ok ? await upstreamRes.json() : null;

    if (upstream && upstream.version > localVersion) {
      banner.innerHTML = "";
      const text = document.createElement("p");
      text.append(
        `A newer version of Club-Site is available (you have v${localVersion}, latest is v${upstream.version}). ` +
        "Updating brings in new features and fixes; your events, team, colors and other content stay as they are. See what's changed on ",
        externalLink(`https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`, "the original repo"),
        ".",
      );
      const button = document.createElement("button");
      button.type = "button";
      button.className = "primary";
      button.textContent = "Update now";
      button.addEventListener("click", () => updateSite(upstream.version));
      banner.append(text, button);
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  } catch {
    banner.hidden = true; // don't block the picker on a failed check
  }
}

function externalLink(href, text) {
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = text;
  return link;
}

// "Update now": downloads a backup of the content, then syncs the fork with
// the template through GitHub's merge-upstream API (same as "Sync fork").
async function updateSite(latestVersion) {
  const banner = document.getElementById("update-banner");
  if (!confirm(
    `Update your site to Club-Site v${latestVersion}?\n\n` +
    "This updates the site's code only — your events, team, colors and other content aren't changed. " +
    "A backup of your content will download first, just in case.",
  )) return;

  const button = banner.querySelector("button");
  button.disabled = true;
  button.textContent = "Updating…";

  const show = (...parts) => {
    banner.innerHTML = "";
    const p = document.createElement("p");
    p.append(...parts);
    banner.append(p);
    return p;
  };
  const forkLink = () => externalLink(`https://github.com/${github.owner}/${github.repo}`, "your site's GitHub page");

  try {
    await downloadBackup(github);
    const result = await github.mergeUpstream();
    if (result.merge_type === "none") {
      show("Your site is already up to date.");
      return;
    }
    show(`Updated to v${latestVersion}. Your site will redeploy in about a minute — then reload this editor to use the new version.`);
    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "Reload editor";
    reload.addEventListener("click", () => location.reload());
    banner.append(reload);
  } catch (err) {
    if (err.kind === "conflict") {
      show(
        "This update conflicts with changes in your site's files, so it can't be applied automatically. " +
        "Open ", forkLink(), " and use \"Sync fork\" there. Keep the backup that just downloaded in case you need to restore anything.",
      );
    } else if (err.kind === "cant-sync") {
      show(`GitHub couldn't update this site automatically (${err.message}). Open `, forkLink(), " and use \"Sync fork\" there.");
    } else if (err.kind === "permission") {
      show(
        "Your access token isn't allowed to do this. It needs Contents: read and write on this repository" +
        (/workflow/i.test(err.message) ? ", and this update also needs the Workflows: read and write permission" : "") +
        ". Or open ", forkLink(), " and use \"Sync fork\" there.",
      );
    } else {
      show(`Update failed: ${err.message}. You can also open `, forkLink(), " and use \"Sync fork\" there.");
    }
  }
}

let github;

function openPicker() {
  showScreen("picker");
  checkForUpdate();
  const list = document.getElementById("template-list");
  list.innerHTML = "Checking your site…";

  // A template with no dataPath (e.g. Assets) has no single file to probe for
  // presence — it's always available, so its "check" is just a resolved marker.
  Promise.all(TEMPLATES.map((t) => t.dataPath ? github.getFile(t.dataPath).catch(() => null) : Promise.resolve(true)))
    .then((results) => {
      list.innerHTML = "";
      TEMPLATES.forEach((template, i) => {
        const present = results[i] !== null;
        const card = document.createElement("div");
        card.className = "template-card";

        const title = document.createElement("h3");
        title.textContent = template.name;
        const desc = document.createElement("p");
        desc.textContent = template.description;

        const button = document.createElement("button");
        button.type = "button";
        if (present) {
          button.textContent = template.actionLabel || "Edit";
        } else if (template.scaffold) {
          button.textContent = "Add to your site";
        } else {
          button.textContent = "Not on your site";
          button.disabled = true;
        }
        button.addEventListener("click", () => openTemplate(template));

        card.append(title, desc, button);
        list.append(card);
      });
    });
}

let currentTemplate = null;

function openTemplate(template) {
  currentTemplate = template;
  showScreen("editor-screen");
  document.getElementById("editor-title").textContent = template.name;
  template.renderEditor(document.getElementById("editor-container"), { github });
}

document.getElementById("connect-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const config = {
    token: document.getElementById("f-token").value.trim(),
    owner: document.getElementById("f-owner").value.trim(),
    repo: document.getElementById("f-repo").value.trim(),
    branch: document.getElementById("f-branch").value.trim() || "main",
  };
  save(config);
  github = new GitHubClient(config.token, config.owner, config.repo, config.branch);
  openPicker();
});

document.getElementById("back-to-picker").addEventListener("click", openPicker);
// Re-fetches the open template's data from GitHub, e.g. to pick up a change
// another officer just saved. Anything unsaved in the form is discarded.
document.getElementById("refresh-editor").addEventListener("click", () => {
  if (!confirm("Reload the latest version from GitHub? Any unsaved changes here will be lost.")) return;
  openTemplate(currentTemplate);
});
document.getElementById("disconnect").addEventListener("click", () => {
  if (!confirm("Disconnect from GitHub? You'll need to re-enter your token to reconnect.")) return;
  localStorage.removeItem(STORAGE_KEY);
  location.reload();
});

document.getElementById("download-backup").addEventListener("click", () => downloadBackup(github));
document.getElementById("restore-file").addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = ""; // allow re-selecting the same file later
  if (file) restoreBackup(github, file, document.getElementById("backup-status"));
});

// Init: pre-fill the connect form, and skip straight to the picker if we
// already have a saved token.
(function init() {
  const saved = loadSaved();
  const guess = guessOwnerRepo();
  document.getElementById("f-token").value = saved.token || "";
  document.getElementById("f-owner").value = saved.owner || guess.owner;
  document.getElementById("f-repo").value = saved.repo || guess.repo;
  document.getElementById("f-branch").value = saved.branch || "main";

  if (saved.token && saved.owner && saved.repo) {
    github = new GitHubClient(saved.token, saved.owner, saved.repo, saved.branch || "main");
    openPicker();
  } else {
    showScreen("connect");
  }
})();
