(() => {
  "use strict";
  if (document.getElementById("school-notes-toggle")) return;

  const subjects = [
    { id: "math", title: "Math", topics: [
      ["Order of operations", "Use PEMDAS: parentheses, exponents, multiplication and division from left to right, then addition and subtraction from left to right.", "Example: 3 + 4 × 2 = 11."],
      ["Fractions", "To add or subtract fractions, use a common denominator. To multiply, multiply numerators and denominators. To divide, multiply by the reciprocal.", "Example: 1/2 + 1/4 = 3/4."],
      ["Slope", "Slope measures how steep a line is. Use m = (y₂ − y₁) / (x₂ − x₁).", "A positive slope rises left to right; a negative slope falls."]
    ]},
    { id: "science", title: "Science", topics: [
      ["Scientific method", "Ask a question, research, form a testable hypothesis, run a controlled experiment, record data, and draw a conclusion.", "Change one independent variable while measuring the dependent variable."],
      ["Cells", "Cells are the basic units of life. The nucleus stores DNA; the cell membrane controls what enters and leaves; mitochondria release usable energy.", "Plant cells also have a cell wall and chloroplasts."],
      ["Forces and motion", "A force is a push or pull. Newton’s second law is F = m × a: net force equals mass times acceleration.", "If net force is zero, motion does not change."]
    ]},
    { id: "english", title: "English", topics: [
      ["Parts of speech", "Nouns name people, places, things, or ideas. Verbs show actions or states. Adjectives describe nouns; adverbs modify verbs, adjectives, or other adverbs.", "In “The bright bird sings,” bright is an adjective and sings is a verb."],
      ["Thesis statements", "A thesis is the main claim of an essay. Make it specific, arguable, and focused so each body paragraph can support it.", "A strong thesis answers the prompt rather than just naming the topic."],
      ["Literary devices", "A metaphor compares without using like or as. A simile uses like or as. Personification gives human traits to nonhuman things.", "Use evidence from the text to explain the effect."]
    ]},
    { id: "history", title: "History", topics: [
      ["Primary and secondary sources", "A primary source comes from the time being studied, such as a letter, photograph, or law. A secondary source explains or analyzes the past.", "Check who created a source, when, why, and for whom."],
      ["Cause and effect", "Historical events often have multiple causes and consequences. Separate immediate triggers from long-term conditions.", "Use specific evidence to connect causes with outcomes."],
      ["Timelines", "Timelines arrange events in chronological order. Pay attention to dates, sequence, and how much time passed between events.", "BCE dates count backward toward 1 CE."]
    ]},
    { id: "study-skills", title: "Study Skills", topics: [
      ["Active recall", "Close your notes and try to explain the idea or answer questions from memory. Then check what you missed.", "Practice in short sessions and revisit difficult ideas."],
      ["Spaced practice", "Review material more than once, with time between sessions. Short reviews over several days are usually more useful than one long cram session.", "Make a quick list of topics to revisit."],
      ["Taking useful notes", "Write key ideas in your own words. Use headings, short bullets, examples, and questions you still need answered.", "After class, add a brief summary without copying everything."]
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
    section.append(title);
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