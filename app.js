(function () {
  "use strict";

  var ALL = [].concat(
    (typeof CHAPTER_1 !== "undefined" ? CHAPTER_1 : []),
    (typeof CHAPTER_2 !== "undefined" ? CHAPTER_2 : []),
    (typeof CHAPTER_3 !== "undefined" ? CHAPTER_3 : []),
    (typeof CHAPTER_4 !== "undefined" ? CHAPTER_4 : [])
  ).filter(function (q) { return q && q.answer != null && Array.isArray(q.choices) && q.choices.length > 0; });

  var STORAGE_KEY = "fireapp_progress_v1";

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function saveProgress(p) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch (e) {}
  }
  var progress = loadProgress();

  function markResult(id, correct) {
    if (!progress[id]) progress[id] = { seen: 0, correct: 0, lastWrong: false };
    progress[id].seen++;
    if (correct) progress[id].correct++;
    progress[id].lastWrong = !correct;
    saveProgress(progress);
  }

  function wrongIds() {
    return Object.keys(progress).filter(function (id) { return progress[id].lastWrong; });
  }

  // ---- data grouping ----
  var chapterOrder = [];
  var chapters = {}; // chapterName -> { sections: { sectionName: [q,...] }, all: [q,...] }

  ALL.forEach(function (q) {
    if (!chapters[q.chapter]) {
      chapters[q.chapter] = { sections: {}, sectionOrder: [], all: [] };
      chapterOrder.push(q.chapter);
    }
    var c = chapters[q.chapter];
    c.all.push(q);
    var sec = q.section || "その他";
    if (!c.sections[sec]) {
      c.sections[sec] = [];
      c.sectionOrder.push(sec);
    }
    c.sections[sec].push(q);
  });

  // ---- state ----
  var state = {
    view: "home",
    chapter: null,
    section: null,   // null = whole chapter
    queue: [],
    idx: 0,
    selected: null,
    answered: false,
    correctCount: 0,
    wrongList: [],
    shuffle: false,
    mode: "normal"   // normal | review
  };

  function shuffleArr(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") e.className = attrs[k];
      else if (k === "html") e.innerHTML = attrs[k];
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] == null) { /* skip: null/undefined means omit the attribute */ }
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      if (c == null) return;
      if (typeof c === "string") e.appendChild(document.createTextNode(c));
      else e.appendChild(c);
    });
    return e;
  }

  var root = document.getElementById("app");

  function render() {
    root.innerHTML = "";
    if (state.view === "home") root.appendChild(renderHome());
    else if (state.view === "chapter") root.appendChild(renderChapter());
    else if (state.view === "quiz") root.appendChild(renderQuiz());
    else if (state.view === "result") root.appendChild(renderResult());
  }

  function renderHome() {
    var wrong = wrongIds();
    var totalAnswered = Object.keys(progress).length;
    var totalCorrect = Object.keys(progress).filter(function (id) { return progress[id].correct > 0 && !progress[id].lastWrong; }).length;

    var wrap = el("div", {}, [
      el("h1", {}, ["消防設備士 問題アプリ"]),
      el("p", { class: "lead" }, ["項目（章・単元）ごとに演習できます。全" + ALL.length + "問。"]),
    ]);

    if (wrong.length > 0) {
      var reviewCard = el("div", { class: "card chapter-card", onclick: function () { startReviewWrong(); } }, [
        el("div", { class: "chapter-title" }, ["🔁 間違えた問題を復習"]),
        el("div", { class: "chapter-meta" }, [wrong.length + " 問"])
      ]);
      wrap.appendChild(reviewCard);
    }

    chapterOrder.forEach(function (chName) {
      var c = chapters[chName];
      var done = c.all.filter(function (q) { return progress[q.id]; }).length;
      var card = el("div", { class: "card chapter-card", onclick: function () { openChapter(chName); } }, [
        el("div", { class: "chapter-title" }, [chName]),
        el("div", { class: "chapter-meta" }, [
          c.all.length + " 問 ・ " + c.sectionOrder.length + " 単元" +
          (done > 0 ? " ・ 学習済み " + done + " 問" : "")
        ])
      ]);
      wrap.appendChild(card);
    });

    if (totalAnswered > 0) {
      wrap.appendChild(el("p", { class: "lead" }, [
        "これまでに " + totalAnswered + " 問に解答（うち正解 " + totalCorrect + " 問）"
      ]));
    }

    return wrap;
  }

  function openChapter(chName) {
    state.view = "chapter";
    state.chapter = chName;
    render();
  }

  function renderChapter() {
    var c = chapters[state.chapter];
    var wrap = el("div");
    wrap.appendChild(el("div", { class: "toprow" }, [
      el("button", { onclick: function () { state.view = "home"; render(); } }, ["← 戻る"]),
    ]));
    wrap.appendChild(el("h1", {}, [state.chapter]));
    wrap.appendChild(el("p", { class: "lead" }, [c.all.length + " 問"]));

    wrap.appendChild(el("div", { class: "card chapter-card", onclick: function () { startQuiz(chName_all()); } }, [
      el("div", { class: "chapter-title" }, ["📘 この章をすべて解く"]),
      el("div", { class: "chapter-meta" }, [c.all.length + " 問"])
    ]));

    function chName_all() { return c.all; }

    var list = el("div", { class: "section-list" });
    c.sectionOrder.forEach(function (sec) {
      var qs = c.sections[sec];
      var done = qs.filter(function (q) { return progress[q.id]; }).length;
      list.appendChild(el("div", {
        class: "section-row",
        onclick: function () { startQuiz(qs, sec); }
      }, [
        el("span", { class: "name" }, [sec]),
        el("span", { class: "count" }, [qs.length + " 問" + (done ? " ・ " + done + "済" : "")])
      ]));
    });
    wrap.appendChild(el("h2", {}, ["単元別に解く"]));
    wrap.appendChild(list);

    return wrap;
  }

  function startQuiz(list, sectionLabel) {
    state.view = "quiz";
    state.queue = state.shuffle ? shuffleArr(list) : list;
    state.idx = 0;
    state.selected = null;
    state.answered = false;
    state.correctCount = 0;
    state.wrongList = [];
    state.mode = "normal";
    state.quizLabel = sectionLabel || state.chapter;
    render();
  }

  function startReviewWrong() {
    var ids = {};
    wrongIds().forEach(function (id) { ids[id] = true; });
    var list = ALL.filter(function (q) { return ids[q.id]; });
    state.view = "quiz";
    state.queue = shuffleArr(list);
    state.idx = 0;
    state.selected = null;
    state.answered = false;
    state.correctCount = 0;
    state.wrongList = [];
    state.mode = "review";
    state.quizLabel = "間違えた問題の復習";
    render();
  }

  function renderQuiz() {
    var q = state.queue[state.idx];
    var wrap = el("div");

    wrap.appendChild(el("div", { class: "toprow" }, [
      el("button", { onclick: function () { state.view = state.mode === "review" ? "home" : "chapter"; render(); } }, ["← 中断して戻る"]),
      el("span", { class: "badge" }, [state.quizLabel])
    ]));

    wrap.appendChild(el("div", { class: "progress-bar" }, [
      el("div", { style: "width:" + Math.round((state.idx / state.queue.length) * 100) + "%" })
    ]));

    wrap.appendChild(el("div", { class: "q-meta" }, [
      (state.idx + 1) + " / " + state.queue.length + "問　" + (q.section || "")
    ]));
    wrap.appendChild(el("div", { class: "q-text" }, [q.question]));

    var choicesWrap = el("div");
    q.choices.forEach(function (choiceText, i) {
      var n = i + 1;
      var classes = "choice";
      if (state.answered) {
        if (n === q.answer) classes += " correct";
        else if (n === state.selected) classes += " wrong";
      } else if (n === state.selected) {
        classes += " selected";
      }
      choicesWrap.appendChild(el("div", {
        class: classes,
        onclick: function () {
          if (state.answered) return;
          state.selected = n;
          render();
        }
      }, [
        el("div", { class: "num" }, [String(n)]),
        el("div", {}, [choiceText])
      ]));
    });
    wrap.appendChild(choicesWrap);

    if (q.hint && !state.answered) {
      wrap.appendChild(el("div", { class: "hint-box" }, ["💡 ヒント: " + q.hint]));
    }

    if (state.answered) {
      var isCorrect = state.selected === q.answer;
      wrap.appendChild(el("div", { class: "result-banner " + (isCorrect ? "correct" : "wrong") }, [
        isCorrect ? "正解です！" : "不正解（正解: " + q.answer + "）"
      ]));
      if (q.explanation) {
        wrap.appendChild(el("div", { class: "explain-box" }, [
          el("span", { class: "label" }, ["解説"]),
          q.explanation
        ]));
      }
    }

    var actions = el("div", { class: "actions" });
    if (!state.answered) {
      actions.appendChild(el("button", {
        class: "primary",
        disabled: state.selected == null ? "disabled" : null,
        onclick: function () {
          if (state.selected == null) return;
          state.answered = true;
          var correct = state.selected === q.answer;
          if (correct) state.correctCount++;
          else state.wrongList.push(q);
          markResult(q.id, correct);
          render();
        }
      }, ["解答する"]));
    } else {
      var isLast = state.idx >= state.queue.length - 1;
      actions.appendChild(el("button", {
        class: "primary",
        onclick: function () {
          if (isLast) {
            state.view = "result";
            render();
          } else {
            state.idx++;
            state.selected = null;
            state.answered = false;
            render();
          }
        }
      }, [isLast ? "結果を見る" : "次の問題へ"]));
    }
    wrap.appendChild(actions);

    return wrap;
  }

  function renderResult() {
    var total = state.queue.length;
    var rate = total ? Math.round((state.correctCount / total) * 100) : 0;
    var wrap = el("div");
    wrap.appendChild(el("h1", {}, ["結果"]));
    wrap.appendChild(el("p", { class: "lead" }, [state.quizLabel]));

    wrap.appendChild(el("div", { class: "card" }, [
      el("div", { class: "summary-line" }, [el("span", {}, ["正解数"]), el("span", {}, [state.correctCount + " / " + total])]),
      el("div", { class: "summary-line" }, [el("span", {}, ["正答率"]), el("span", {}, [rate + "%"])])
    ]));

    if (state.wrongList.length > 0) {
      wrap.appendChild(el("h2", {}, ["間違えた問題"]));
      var card = el("div", { class: "card" });
      state.wrongList.forEach(function (q) {
        card.appendChild(el("div", { class: "summary-line" }, [
          el("span", {}, [q.id]),
          el("span", {}, [q.question.slice(0, 20) + (q.question.length > 20 ? "…" : "")])
        ]));
      });
      wrap.appendChild(card);
    }

    var actions = el("div", { class: "actions" });
    actions.appendChild(el("button", { class: "primary", onclick: function () { startQuiz(state.queue); } }, ["もう一度同じ問題を解く"]));
    if (state.wrongList.length > 0) {
      actions.appendChild(el("button", { onclick: function () { startQuiz(state.wrongList, "この回の間違い直し"); } }, ["間違えた問題だけ解き直す"]));
    }
    actions.appendChild(el("button", { onclick: function () { state.view = "home"; render(); } }, ["ホームへ"]));
    wrap.appendChild(actions);

    return wrap;
  }

  if (ALL.length === 0) {
    root.appendChild(el("div", { class: "empty" }, [
      "問題データがまだ読み込まれていません。data/chapter1.js 〜 chapter4.js を確認してください。"
    ]));
  } else {
    render();
  }
})();
