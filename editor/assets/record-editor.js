// Generic "single record in one file" editor: load -> one form -> save as
// one commit. Sibling to list-editor.js — same field/parse/serialize shape,
// but for a single JSON object instead of an array of records (e.g.
// who-we-are/info.json or site.json, vs. calendar events or admins).
// Field types: "text", "textarea", "lines" (textarea <-> string array,
// one entry per non-empty line), "checkbox" (boolean), "color" (hex string —
// give the field a `default`, since an empty color input reads as #000000),
// "date" (YYYY-MM-DD string, empty when unset).

// Field types backed by an <input> and the type= they use; everything else
// renders as a <textarea>.
const INPUT_TYPES = { text: "text", checkbox: "checkbox", color: "color", date: "date" };

async function renderRecordEditor(container, config) {
  const { github, dataPath, fields, parse, serialize, commitMessage } = config;

  container.innerHTML = "";
  const status = document.createElement("p");
  status.className = "status";
  status.textContent = "Loading…";
  container.append(status);

  let file;
  try {
    file = await github.getFile(dataPath);
  } catch (err) {
    status.textContent = err.message;
    return;
  }
  // A record in the exact shape a save reads back from the form, so the
  // merge in saveWithMerge sees untouched fields as unchanged.
  function normalizeRecord(record) {
    const normalized = { ...record };
    for (const f of fields) {
      const value = record[f.key];
      if (f.type === "checkbox") normalized[f.key] = !!value;
      else if (f.type === "lines") normalized[f.key] = (value || []).map((line) => String(line).trim()).filter(Boolean);
      else normalized[f.key] = String(value || f.default || "").trim();
    }
    return normalized;
  }

  function fillInputs(record) {
    for (const f of fields) {
      const input = inputs[f.key];
      if (f.type === "checkbox") input.checked = !!record[f.key];
      else if (f.type === "lines") input.value = (record[f.key] || []).join("\n");
      else input.value = record[f.key] || f.default || "";
    }
  }

  const record = file ? parse(file.text) : {};
  let base = normalizeRecord(record);
  status.remove();

  const form = document.createElement("div");
  form.className = "record-form";
  const inputs = {};

  for (const f of fields) {
    const label = document.createElement("label");
    const isCheckbox = f.type === "checkbox";
    const inputType = INPUT_TYPES[f.type];
    const input = document.createElement(inputType ? "input" : "textarea");
    if (inputType) input.type = inputType;
    input.className = `f-${f.key}`;

    if (isCheckbox) {
      label.className = "checkbox-field";
      label.append(input, document.createTextNode(f.label));
    } else {
      label.textContent = f.label + (f.required ? "" : " (optional)");
      label.append(input);
    }

    form.append(label);
    inputs[f.key] = input;
  }
  fillInputs(record);

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.className = "primary";
  saveButton.textContent = "Save changes";

  const saveStatus = document.createElement("p");
  saveStatus.className = "status";

  saveButton.addEventListener("click", async () => {
    // Start from the loaded record so keys this form doesn't edit survive the
    // save — site.json is shared by the Home Page and Colors cards.
    const newRecord = { ...base };
    for (const f of fields) {
      if (f.type === "checkbox") {
        newRecord[f.key] = inputs[f.key].checked;
        continue;
      }
      const value = inputs[f.key].value.trim();
      newRecord[f.key] = f.type === "lines"
        ? value.split("\n").map((line) => line.trim()).filter(Boolean)
        : value;
    }

    const missing = fields.filter((f) => f.required && f.type !== "checkbox" && !(newRecord[f.key] && newRecord[f.key].length));
    if (missing.length) {
      saveStatus.textContent = `Please fill in: ${missing.map((f) => f.label).join(", ")}`;
      return;
    }

    saveButton.disabled = true;
    saveStatus.textContent = "Saving…";
    try {
      const result = await saveWithMerge({
        github, dataPath, file, base, mine: newRecord, serialize, commitMessage,
        parse: (text) => normalizeRecord(parse(text)),
        merge: mergeRecord,
      });
      file = result.file;
      base = result.saved;
      if (result.merged) fillInputs(base);
      saveStatus.textContent = saveStatusText(result);
    } catch (err) {
      saveStatus.textContent = err.message;
    }
    saveButton.disabled = false;
  });

  container.append(form, saveButton, saveStatus);
}
