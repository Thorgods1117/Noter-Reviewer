(() => {
  "use strict";
  document.getElementById("arcade-notes-toggle")?.remove();
  document.getElementById("arcade-notes-panel")?.remove();
  document.getElementById("arcade-random-notes-style")?.remove();
  if (document.getElementById("school-notes-toggle")) return;

  const subjects = [
    { id: "math", title: "Math", topics: [
      ["Order of operations", "Use PEMDAS: parentheses, exponents, multiplication and division from left to right, then addition and subtraction from left to right.", "Example: 3 + 4 × 2 = 11."],
      ["Fractions", "To add or subtract fractions, use a common denominator. To multiply, multiply numerators and denominators. To divide, multiply by the reciprocal.", "Example: 1/2 + 1/4 = 3/4."],
      ["Slope", "Slope measures how steep a line is. Use m = (y₂ − y₁) / (x₂ − x₁).", "A positive slope rises left to right; a negative slope falls."],
      ["Ratios and proportions", "A ratio compares quantities. A proportion says two ratios are equal. Cross-multiply to solve a proportion when denominators are nonzero.", "Example: 2/3 = x/12, so x = 8."],
      ["Linear equations", "Keep an equation balanced by doing the same operation to both sides. Undo addition or subtraction first, then multiplication or division.", "Example: 3x + 5 = 20 gives x = 5."],
      ["Area and perimeter", "Perimeter is the distance around a shape. Area measures the space inside it. Include square units for area.", "Rectangle: perimeter = 2l + 2w; area = l × w."]
    ]},
    { id: "science", title: "Science", topics: [
      ["Scientific method", "Ask a question, research, form a testable hypothesis, run a controlled experiment, record data, and draw a conclusion.", "Change one independent variable while measuring the dependent variable."],
      ["Cells", "Cells are the basic units of life. The nucleus stores DNA; the cell membrane controls what enters and leaves; mitochondria release usable energy.", "Plant cells also have a cell wall and chloroplasts."],
      ["Forces and motion", "A force is a push or pull. Newton’s second law is F = m × a: net force equals mass times acceleration.", "If net force is zero, motion does not change."],
      ["Atoms and elements", "Atoms contain protons and neutrons in a nucleus, with electrons around it. An element is defined by its number of protons.", "The periodic table organizes elements by atomic number."],
      ["Ecosystems", "An ecosystem includes living organisms and the nonliving environment. Producers make food, consumers eat organisms, and decomposers recycle matter.", "Energy moves through food chains; matter is recycled."],
      ["States of matter", "Solids keep their shape, liquids flow while keeping volume, and gases spread to fill their container.", "Melting changes a solid to a liquid; condensation changes gas to liquid."]
    ]},
    { id: "english", title: "English", topics: [
      ["Parts of speech", "Nouns name people, places, things, or ideas. Verbs show actions or states. Adjectives describe nouns; adverbs modify verbs, adjectives, or other adverbs.", "In “The bright bird sings,” bright is an adjective and sings is a verb."],
      ["Thesis statements", "A thesis is the main claim of an essay. Make it specific, arguable, and focused so each body paragraph can support it.", "A strong thesis answers the prompt rather than just naming the topic."],
      ["Literary devices", "A metaphor compares without using like or as. A simile uses like or as. Personification gives human traits to nonhuman things.", "Use evidence from the text to explain the effect."],
      ["Sentence structure", "A complete sentence needs a subject and a predicate and must express a complete thought. Avoid fragments and run-ons.", "Read each sentence aloud and check that its clauses are joined correctly."],
      ["Using evidence", "Introduce a quotation or detail, provide the evidence, and explain how it supports your claim. Cite sources in the format your teacher requests.", "Evidence should directly support the point in the paragraph."],
      ["Punctuation", "Use commas to separate items and introductory elements. Use apostrophes for contractions and possession.", "A semicolon can connect closely related independent clauses."]
    ]},
    { id: "history", title: "History", topics: [
      ["Primary and secondary sources", "A primary source comes from the time being studied, such as a letter, photograph, or law. A secondary source explains or analyzes the past.", "Check who created a source, when, why, and for whom."],
      ["Cause and effect", "Historical events often have multiple causes and consequences. Separate immediate triggers from long-term conditions.", "Use specific evidence to connect causes with outcomes."],
      ["Timelines", "Timelines arrange events in chronological order. Pay attention to dates, sequence, and how much time passed between events.", "BCE dates count backward toward 1 CE."],
      ["Geography and history", "Location, climate, resources, and trade routes can influence where communities develop and how they interact.", "Use maps alongside written sources to understand historical context."],
      ["Government and citizenship", "When studying a government, identify its institutions, how leaders are selected, and how laws are made and enforced.", "Compare primary documents with later explanations."],
      ["Evaluating sources", "Look for the author's perspective, intended audience, evidence, and possible bias. Corroborate important claims with independent sources.", "One source rarely tells the whole story."]
    ]},
    { id: "study-skills", title: "Study Skills", topics: [
      ["Active recall", "Close your notes and try to explain the idea or answer questions from memory. Then check what you missed.", "Practice in short sessions and revisit difficult ideas."],
      ["Spaced practice", "Review material more than once, with time between sessions. Short reviews over several days are usually more useful than one long cram session.", "Make a quick list of topics to revisit."],
      ["Taking useful notes", "Write key ideas in your own words. Use headings, short bullets, examples, and questions you still need answered.", "After class, add a brief summary without copying everything."],
      ["Break big tasks into steps", "Turn a large assignment into smaller actions with clear outcomes. Estimate the time needed and start with the first manageable step.", "A checklist makes progress visible."],
      ["Prepare for tests", "Use practice questions, explain concepts in your own words, and review mistakes to find topics that need more attention.", "Mix question types instead of only rereading."],
      ["Organize digital files", "Use clear file names and folders for each class. Keep assignment instructions and final submissions easy to distinguish.", "A descriptive filename is easier to find later."]
    ]}
  ];

  const style = document.createElement("style");
  style.textContent = `
    #school-notes-toggle{position:fixed;right:18px;bottom:18px;z-index:13000;padding:12px 17px;border:1px solid var(--cyan,#64e7e0);border-radius:999px;background:var(--panel,#111827);color:var(--text,#fff);font:800 12px/1 var(--mono,monospace);letter-spacing:.7px;box-shadow:0 8px 28px #0007;cursor:pointer}
    #school-notes-overlay{position:fixed;inset:0;z-index:12999;display:flex;flex-direction:column;background:var(--bg,#080d18);color:var(--text,#fff);font-family:inherit}
    #school-notes-overlay[hidden]{display:none}
    .school-notes-head{display:flex;align-items:center;justify-content:space-between;gap:15px;padding:16px 22px;border-bottom:1px solid var(--line,#ffffff24);background:var(--panel,#111827)}
    .school-notes-head h2{margin:0;font-size:20px}.school-notes-head p{margin:4px 0 0;color:var(--muted,#aab4c5);font-size:12px}
    #school-notes-close{border:1px solid var(--line,#ffffff35);border-radius:8px;background:transparent;color:inherit;padding:9px 13px;font:700 12px var(--mono,monospace);cursor:pointer}
    .school-notes-layout{display:grid;grid-template-columns:220px minmax(0,1fr);min-height:0;flex:1}
    .school-notes-nav{overflow-y:auto;padding:18px 12px;border-right:1px solid var(--line,#ffffff24);background:var(--panel,#111827)}
    .school-notes-nav a{display:block;margin:0 0 7px;padding:12px;border-radius:8px;color:var(--text,#fff);text-decoration:none;font-size:13px}
    .school-notes-nav a:hover,.school-notes-nav a:focus{background:var(--panel2,#ffffff12);outline:1px solid var(--cyan,#64e7e0)}
    .school-notes-content{overflow-y:auto;overscroll-behavior:contain;scroll-behavior:smooth;padding:24px clamp(18px,4vw,56px) 60px}
    .school-notes-section{max-width:900px;margin:0 auto 36px;scroll-margin-top:20px}
    .school-notes-section h3{margin:0 0 15px;font-size:clamp(21px,3vw,30px)}
    .school-notes-visual{display:flex;align-items:center;gap:16px;margin:0 0 16px;padding:13px 16px;border:1px solid var(--line,#ffffff24);border-radius:10px;background:var(--panel,#111827)}
    .school-notes-visual svg{width:84px;height:70px;flex:none}.school-notes-visual p{margin:0;color:var(--muted,#aab4c5);font-size:13px;line-height:1.5}.school-notes-visual strong{display:block;color:var(--text,#fff);margin-bottom:3px}
    @media(max-width:620px){.school-notes-visual{gap:10px;padding:10px}.school-notes-visual svg{width:62px;height:58px}}
    .school-notes-topic{margin:12px 0;padding:17px;border:1px solid var(--line,#ffffff24);border-radius:10px;background:var(--panel,#111827)}
    .school-notes-topic h4{margin:0 0 8px;color:var(--cyan,#64e7e0);font-size:15px}
    .school-notes-topic p{margin:7px 0;line-height:1.65;font-size:14px}
    .school-notes-example{color:var(--muted,#aab4c5)}
    @media(max-width:620px){.school-notes-head{padding:12px 14px}.school-notes-layout{grid-template-columns:112px minmax(0,1fr)}.school-notes-nav{padding:12px 6px}.school-notes-nav a{padding:10px 7px;font-size:11px}.school-notes-content{padding:18px 12px 45px}.school-notes-topic{padding:13px}.school-notes-head h2{font-size:17px}}
  `;
  document.head.append(style);

  const overlay = document.createElement("section");
  overlay.id = "school-notes-overlay";
  overlay.hidden = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "School notes");
  const head = document.createElement("header");
  head.className = "school-notes-head";
  const intro = document.createElement("div");
  intro.innerHTML = "<h2>SCHOOL NOTES</h2><p>Quick reference notes by subject. Select a section to jump to it.</p>";
  const close = document.createElement("button");
  close.id = "school-notes-close";
  close.type = "button";
  close.textContent = "CLOSE ✕";
  head.append(intro, close);

  const layout = document.createElement("div");
  layout.className = "school-notes-layout";
  const nav = document.createElement("nav");
  nav.className = "school-notes-nav";
  nav.setAttribute("aria-label", "School note sections");
  const content = document.createElement("main");
  content.className = "school-notes-content";
  subjects.forEach(subject => {
    const link = document.createElement("a");
    link.href = "#" + subject.id;
    link.textContent = subject.title;
    link.addEventListener("click", event => {
      event.preventDefault();
      content.querySelector("#" + subject.id)?.scrollIntoView({behavior:"smooth",block:"start"});
    });
    nav.append(link);
    const section = document.createElement("section");
    section.className = "school-notes-section";
    section.id = subject.id;
    const title = document.createElement("h3");
    title.textContent = subject.title;
    const visual = document.createElement("div");
    visual.className = "school-notes-visual";
    const art = document.createElementNS("http://www.w3.org/2000/svg","svg");
    art.setAttribute("viewBox","0 0 120 90");
    art.setAttribute("role","img");
    art.setAttribute("aria-label",subject.title+" study illustration");
    const artShapes = {
      math:'<path d="M12 72H108M22 80V10" stroke="#7dd3fc" stroke-width="3"/><path d="M22 66L92 16" stroke="#fbbf24" stroke-width="4"/><circle cx="57" cy="47" r="5" fill="#fbbf24"/>',
      science:'<ellipse cx="60" cy="45" rx="43" ry="17" fill="none" stroke="#7dd3fc" stroke-width="3" transform="rotate(35 60 45)"/><ellipse cx="60" cy="45" rx="43" ry="17" fill="none" stroke="#a78bfa" stroke-width="3" transform="rotate(-35 60 45)"/><circle cx="60" cy="45" r="8" fill="#fbbf24"/>',
      english:'<path d="M12 20Q36 12 60 25V76Q36 63 12 72ZM108 20Q84 12 60 25V76Q84 63 108 72Z" fill="#7dd3fc" fill-opacity=".2" stroke="#7dd3fc" stroke-width="3"/><path d="M60 25V76M23 35l25 5m-25 7 25 5m24-17 25-5m-25 17 25-5" stroke="#fbbf24" stroke-width="3"/>',
      history:'<path d="M12 48H108" stroke="#7dd3fc" stroke-width="4"/><path d="M25 48V25m35 23V12m35 23v13" stroke="#7dd3fc" stroke-width="3"/><circle cx="25" cy="48" r="7" fill="#fbbf24"/><circle cx="60" cy="48" r="7" fill="#a78bfa"/><circle cx="95" cy="48" r="7" fill="#34d399"/>',
      "study-skills":'<rect x="27" y="10" width="66" height="72" rx="7" fill="#7dd3fc" fill-opacity=".16" stroke="#7dd3fc" stroke-width="3"/><path d="M40 31l6 6 10-12M40 52l6 6 10-12M40 70h38M67 28h13M67 49h13" fill="none" stroke="#34d399" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
    };
    art.innerHTML = artShapes[subject.id] || "";
    const visualText = document.createElement("p");
    const visualStrong = document.createElement("strong");
    visualStrong.textContent = subject.title+" visual guide";
    visualText.append(visualStrong,document.createTextNode("A quick visual reminder to connect the ideas in this section."));
    visual.append(art,visualText);
    section.append(title,visual);
    subject.topics.forEach(topic => {
      const card = document.createElement("article");
      card.className = "school-notes-topic";
      const h = document.createElement("h4"); h.textContent = topic[0];
      const p = document.createElement("p"); p.textContent = topic[1];
      const example = document.createElement("p"); example.className = "school-notes-example"; example.textContent = topic[2];
      card.append(h,p,example); section.append(card);
    });
    content.append(section);
  });
  layout.append(nav,content);
  overlay.append(head,layout);
  const button = document.createElement("button");
  button.id = "school-notes-toggle";
  button.type = "button";
  button.textContent = "SCHOOL NOTES";
  button.setAttribute("aria-expanded","false");
  const setOpen = open => {
    overlay.hidden = !open;
    button.setAttribute("aria-expanded",String(open));
    button.textContent = open ? "HIDE NOTES" : "SCHOOL NOTES";
    document.body.style.overflow = open ? "hidden" : "";
    if (open) close.focus(); else button.focus();
  };
  button.addEventListener("click",()=>setOpen(overlay.hidden));
  close.addEventListener("click",()=>setOpen(false));
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!overlay.hidden)setOpen(false);});
  document.body.append(overlay,button);
})();