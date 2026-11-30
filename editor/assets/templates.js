// The template registry. Each entry describes one template site the picker
// can show; editor.js is generic over this list. The editing UI itself is
// shared — list-editor.js for a list of records (calendar, admins),
// record-editor.js for a single record (who-we-are) — each template just
// configures fields and how to parse/serialize its data file. See
// docs/editor/README.md.

function makeUid(date, summary, taken) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const slug = summary.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
  let uid = `${stamp}-${slug}@club-site`;
  let n = 2;
  while (taken.has(uid)) uid = `${stamp}-${slug}-${n++}@club-site`;
  return uid;
}

function dateToInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeToInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const TEMPLATES = [
  {
    id: "calender",
    name: "Calendar",
    description: "A list of upcoming and past events.",
    dataPath: "calender/events.ics",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderListEditor(container, {
      github: ctx.github,
      dataPath: "calender/events.ics",
      fields: [
        { key: "date", label: "Date", type: "date", required: true },
        { key: "time", label: "Time", type: "time" },
        { key: "endDate", label: "End date", type: "date" },
        { key: "endTime", label: "End time", type: "time" },
        { key: "summary", label: "Event title", type: "text", required: true },
        { key: "location", label: "Location", type: "text" },
        { key: "description", label: "Description", type: "text" },
      ],
      parse: parseICS,
      serialize: serializeICS,
      idKey: "uid",
      generateId: (record, taken) => makeUid(record.date, record.summary, taken),
      toValues: (record) => ({
        date: record.date ? dateToInputValue(record.date) : "",
        time: record.hasTime ? timeToInputValue(record.date) : "",
        endDate: record.end ? dateToInputValue(record.end) : "",
        endTime: record.hasEndTime ? timeToInputValue(record.end) : "",
        summary: record.summary || "",
        location: record.location || "",
        description: record.description || "",
      }),
      fromValues: (values) => {
        const [y, m, d] = values.date.split("-").map(Number);
        const hasTime = !!values.time;
        const [hh, mm] = hasTime ? values.time.split(":").map(Number) : [0, 0];
        const date = new Date(y, m - 1, d, hh, mm);

        let end = null, hasEndTime = false;
        if (values.endDate) {
          const [ey, em, ed] = values.endDate.split("-").map(Number);
          hasEndTime = !!values.endTime;
          const [ehh, emm] = hasEndTime ? values.endTime.split(":").map(Number) : [0, 0];
          const candidate = new Date(ey, em - 1, ed, ehh, emm);
          // An untimed end only needs to be on/after the start's calendar day
          // (its own time-of-day is midnight and shouldn't be compared against
          // a timed start later the same day).
          const floor = hasEndTime ? date : new Date(y, m - 1, d);
          if (candidate >= floor) end = candidate;
        }

        return {
          date,
          hasTime,
          end,
          hasEndTime: end ? hasEndTime : false,
          summary: values.summary,
          location: values.location,
          description: values.description,
        };
      },
      commitMessage: "Update events via editor",
      repeat: {
        dateKey: "date",
        endDateKey: "endDate",
        formatDate: dateToInputValue,
        frequencies: [
          { value: "weekly", label: "Weekly", addToDate: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7) },
          { value: "biweekly", label: "Every 2 weeks", addToDate: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 14) },
          { value: "monthly", label: "Monthly", addToDate: (d) => new Date(d.getFullYear(), d.getMonth() + 1, d.getDate()) },
        ],
      },
    }),
  },
  {
    id: "about",
    name: "Our Team",
    description: "Club officers: name, role, bio, and photo.",
    dataPath: "about/admins.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderListEditor(container, {
      github: ctx.github,
      dataPath: "about/admins.json",
      fields: [
        { key: "photo", label: "Photo path", type: "text" },
        { key: "name", label: "Name", type: "text", required: true },
        { key: "role", label: "Role", type: "text", required: true },
        { key: "bio", label: "Bio", type: "textarea" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (records) => JSON.stringify(records, null, 2),
      commitMessage: "Update admins via editor",
      reorder: true,
    }),
  },
  {
    id: "who-we-are",
    name: "Who We Are",
    description: "Club mission, photo, and why it's worth taking seriously.",
    dataPath: "who-we-are/info.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderRecordEditor(container, {
      github: ctx.github,
      dataPath: "who-we-are/info.json",
      fields: [
        { key: "photo", label: "Photo path", type: "text" },
        { key: "mission", label: "Mission", type: "textarea", required: true },
        { key: "reasons", label: "Reasons (one per line)", type: "lines" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (record) => JSON.stringify(record, null, 2),
      commitMessage: "Update Who We Are via editor",
    }),
  },
  {
    id: "rewards",
    name: "Awards",
    description: "Recognition and awards given to members: who, what, when, and why.",
    dataPath: "rewards/awards.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderListEditor(container, {
      github: ctx.github,
      dataPath: "rewards/awards.json",
      fields: [
        { key: "photo", label: "Photo path", type: "text" },
        { key: "award", label: "Award", type: "text", required: true },
        { key: "recipient", label: "Recipient", type: "text", required: true },
        { key: "date", label: "Date", type: "date" },
        { key: "description", label: "Description", type: "textarea" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (records) => JSON.stringify(records, null, 2),
      commitMessage: "Update awards via editor",
      reorder: true,
      prependNew: true,
    }),
  },
  {
    id: "site",
    name: "Home Page",
    description: "Site title, temporary announcement banner, logo, app icon, per-option custom icons, page/box/text colors, and which home page tiles are shown.",
    dataPath: "site.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderRecordEditor(container, {
      github: ctx.github,
      dataPath: "site.json",
      fields: [
        { key: "title", label: "Site title", type: "text", required: true },
        { key: "siteDescription", label: "Search engine description (one or two sentences about your club, shown under your site in Google)", type: "textarea" },
        { key: "showBanner", label: "Show announcement banner", type: "checkbox" },
        { key: "bannerText", label: "Banner message", type: "textarea" },
        { key: "bannerLink", label: "Banner link URL", type: "text" },
        { key: "bannerUntil", label: "Hide banner automatically after", type: "date" },
        { key: "bannerBackground", label: "Banner background color", type: "color", default: "#ffcc00" },
        { key: "bannerTextColor", label: "Banner text color", type: "color", default: "#000000" },
        { key: "showIcons", label: "Show icons", type: "checkbox" },
        { key: "logo", label: "Logo image path", type: "text" },
        { key: "logoBackground", label: "Logo background color", type: "color", default: "#ffffff" },
        { key: "appIcon", label: "App icon image path (browser tab and phone home screen; a square PNG, ideally 180×180 or larger)", type: "text" },
        { key: "customColors", label: "Customize page colors", type: "checkbox" },
        { key: "pageBackground", label: "Page background color", type: "color", default: "#ffffff" },
        { key: "linksBackground", label: "Options box background color", type: "color", default: "#ffffff" },
        { key: "titleColor", label: "Title color", type: "color", default: "#000000" },
        { key: "linksTextColor", label: "Options text color", type: "color", default: "#000000" },
        { key: "hideWhoWeAre", label: "Hide Who We Are page", type: "checkbox" },
        { key: "iconWhoWeAre", label: "Who We Are icon image path", type: "text" },
        { key: "hideCalender", label: "Hide Calendar page", type: "checkbox" },
        { key: "iconCalender", label: "Calendar icon image path", type: "text" },
        { key: "hideAbout", label: "Hide Our Team page", type: "checkbox" },
        { key: "iconAbout", label: "Our Team icon image path", type: "text" },
        { key: "hideRewards", label: "Hide Awards page", type: "checkbox" },
        { key: "iconRewards", label: "Awards icon image path", type: "text" },
        { key: "hideResources", label: "Hide Resources page", type: "checkbox" },
        { key: "iconResources", label: "Resources icon image path", type: "text" },
        { key: "feedbackUrl", label: "Feedback link URL (e.g. a Google Form — leave empty to hide the Feedback button)", type: "text" },
        { key: "hideFeedback", label: "Hide Feedback link", type: "checkbox" },
        { key: "iconFeedback", label: "Feedback icon image path", type: "text" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (record) => JSON.stringify(record, null, 2),
      commitMessage: "Update home page via editor",
    }),
  },
  {
    id: "colors",
    name: "Colors",
    description: "Site-wide colors for every page except the home page: puts each page's content in a box on a colored background, with box, text, and link colors.",
    // Shares site.json with the Home Page card; record-editor.js keeps the
    // keys this form doesn't list.
    dataPath: "site.json",
    scaffold: null,

    renderEditor: (container, ctx) => renderRecordEditor(container, {
      github: ctx.github,
      dataPath: "site.json",
      fields: [
        { key: "themeColors", label: "Use custom colors on all pages (except home)", type: "checkbox" },
        { key: "themePageBackground", label: "Page background color", type: "color", default: "#e8ecf4" },
        { key: "themeBoxBackground", label: "Box background color", type: "color", default: "#ffffff" },
        { key: "themeTextColor", label: "Text color", type: "color", default: "#000000" },
        { key: "themeLinkColor", label: "Link color", type: "color", default: "#0645ad" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (record) => JSON.stringify(record, null, 2),
      commitMessage: "Update colors via editor",
    }),
  },
  {
    id: "resources",
    name: "Resources",
    description: "Useful links for members: title, URL, description, and photo.",
    dataPath: "resources/links.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderListEditor(container, {
      github: ctx.github,
      dataPath: "resources/links.json",
      fields: [
        { key: "title", label: "Title", type: "text", required: true },
        { key: "url", label: "URL", type: "url", required: true },
        { key: "description", label: "Description", type: "textarea" },
        { key: "photo", label: "Photo path", type: "text" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (records) => JSON.stringify(records, null, 2),
      commitMessage: "Update resources via editor",
      reorder: true,
    }),
  },
  {
    id: "home-links",
    name: "Home Page Links",
    description: "Extra tiles on the home page, each with a custom title, link, and photo.",
    dataPath: "home-links.json",
    // Already ships in every fork of Club-Site — nothing to create.
    scaffold: null,

    renderEditor: (container, ctx) => renderListEditor(container, {
      github: ctx.github,
      dataPath: "home-links.json",
      fields: [
        { key: "title", label: "Title", type: "text", required: true },
        { key: "url", label: "URL", type: "url", required: true },
        { key: "photo", label: "Photo path", type: "text" },
      ],
      parse: (text) => JSON.parse(text),
      serialize: (records) => JSON.stringify(records, null, 2),
      commitMessage: "Update home page links via editor",
      reorder: true,
    }),
  },
  {
    id: "assets",
    name: "Assets",
    description: "Upload, browse, and delete images used across your site.",
    // No single data file to check for — always available, not something to
    // scaffold. See the dataPath-less handling in editor.js/backup.js.
    dataPath: null,
    scaffold: null,
    actionLabel: "Manage",

    renderEditor: (container, ctx) => renderAssetManager(container, ctx),
  },
];
