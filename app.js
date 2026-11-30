(function () {
  "use strict";

  var ALL = [].concat(
    (typeof CHAPTER_1 !== "undefined" ? CHAPTER_1 : []),
    (typeof CHAPTER_2 !== "undefined" ? CHAPTER_2 : []),
    (typeof CHAPTER_3 !== "undefined" ? CHAPTER_3 : []),
    (typeof CHAPTER_4 !== "undefined" ? CHAPTER_4 : [])
  ).filter(function (q) { return q && q.answer != null && Array.isArray(q.choices) && q.choices.length > 0; });

  var BY_ID = {};
  ALL.forEach(function (q) { BY_ID[q.id] = q; });

  var STORAGE_KEY = "fireapp_progress_v1";
  var SESSION_KEY = "fireapp_sessions_v1";

  function loadJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function saveJSON(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }
  var progress = loadJSON(STORAGE_KEY);

  function markResult(id, correct) {
    if (!progress[id]) progress[id] = { seen: 0, correct: 0, lastWrong: false };
    progress[id].seen++;
    if (correct) progress[id].correct++;
    progress[id].lastWrong = !correct;
    saveJSON(STORAGE_KEY, progress);
  }

  function wrongIds() {
    return Object.keys(progress).filter(function (id) { return progress[id].lastWrong; });
  }

  // ---- in-progress sessions (resume) ----
  // sessionKey -> { label, chapter, mode, ids, idx, selected, answered, results, correctCount, updated }
  var sessions = loadJSON(SESSION_KEY);

  function saveSession() {
    if (!state.sessionKey) return;
    sessions[state.sessionKey] = {
      label: state.quizLabel,
      chapter: state.chapter,
      mode: state.mode,
      ids: state.queue.map(function (q) { return q.id; }),
      idx: state.idx,
      selected: state.selected,
      answered: state.answered,
      results: state.results,
      correctCount: state.correctCount,
      updated: Date.now()
    };
    saveJSON(SESSION_KEY, sessions);
  }

  function clearSession(key) {
    if (!key || !sessions[key]) return;
    delete sessions[key];
    saveJSON(SESSION_KEY, sessions);
  }

  function chapterKey(chName) { return "ch:" + chName; }
  function sectionKey(chName, sec) { return "sec:" + chName + "|" + sec; }

  function resumeSession(key) {
    var s = sessions[key];
    if (!s) return;
    var queue = s.ids.map(function (id) { return BY_ID[id]; }).filter(Boolean);
    if (queue.length === 0) { clearSession(key); render(); return; }
    state.view = "quiz";
    state.sessionKey = key;
    state.chapter = s.chapter;
    state.mode = s.mode || "normal";
    state.quizLabel = s.label;
    state.queue = queue;
    state.idx = Math.min(s.idx, queue.length - 1);
    state.selected = s.selected;
    state.answered = !!s.answered;
    state.results = s.results || {};
    tally();
    render();
  }

  function latestSessionKey() {
    var keys = Object.keys(sessions);
    if (keys.length === 0) return null;
    keys.sort(function (a, b) { return sessions[b].updated - sessions[a].updated; });
    return keys[0];
  }

  // Shown on app launch when there is an unfinished quiz.
  function renderWelcome() {
    var key = latestSessionKey();
    var s = sessions[key];
    var wrap = el("div");
    wrap.appendChild(el("h1", {}, ["おかえりなさい"]));
    wrap.appendChild(el("p", { class: "lead" }, ["前回の続きがあります。"]));
    wrap.appendChild(el("div", { class: "card resume-card" }, [
      el("div", { class: "chapter-title" }, [s.label]),
      el("div", { class: "chapter-meta" }, [
        s.ids.length + " 問中 " + (s.idx + 1) + " 問目で中断 ・ ここまで正解 " + (s.correctCount || 0) + " 問"
      ]),
      el("div", { class: "actions" }, [
        el("button", { class: "primary", onclick: function () { resumeSession(key); } }, ["▶ 続きから再開する"]),
        el("button", { onclick: function () { state.view = "home"; render(); } }, ["ホームへ"])
      ])
    ]));
    return wrap;
  }
  function sessionText(s) {
    return (s.idx + 1) + " / " + s.ids.length + " 問目から";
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
    queue: [],
    idx: 0,
    selected: null,
    answered: false,
    results: {},     // question id -> true/false for this run
    correctCount: 0,
    wrongList: [],
    shuffle: false,
    mode: "normal",  // normal | review
    sessionKey: null,
    pick: null       // { label, list, key } for the question picker view
  };

  function tally() {
    state.correctCount = 0;
    state.wrongList = [];
    state.queue.forEach(function (q) {
      if (state.results[q.id] === true) state.correctCount++;
      else if (state.results[q.id] === false) state.wrongList.push(q);
    });
  }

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
    else if (state.view === "pick") root.appendChild(renderPick());
    else if (state.view === "quiz") root.appendChild(renderQuiz());
    else if (state.view === "result") root.appendChild(renderResult());
    else if (state.view === "welcome") root.appendChild(renderWelcome());
    window.scrollTo(0, 0);
  }

  function renderHome() {
    var wrong = wrongIds();
    var totalAnswered = Object.keys(progress).length;
    var totalCorrect = Object.keys(progress).filter(function (id) { return progress[id].correct > 0 && !progress[id].lastWrong; }).length;

    var wrap = el("div", {}, [
      el("h1", {}, ["消防設備士 問題アプリ"]),
      el("p", { class: "lead" }, ["項目（章・単元）ごとに演習できます。全" + ALL.length + "問。"]),
    ]);

    var keys = Object.keys(sessions).sort(function (a, b) { return sessions[b].updated - sessions[a].updated; });
    if (keys.length > 0) {
      wrap.appendChild(el("h2", {}, ["途中の問題"]));
      keys.forEach(function (key) {
        var s = sessions[key];
        wrap.appendChild(el("div", { class: "card chapter-card resume-card", onclick: function () { resumeSession(key); } }, [
          el("div", { class: "chapter-title" }, ["▶ 続きから: " + s.label]),
          el("div", { class: "chapter-meta" }, [sessionText(s) + " ・ ここまで正解 " + (s.correctCount || 0) + " 問"])
        ]));
      });
      wrap.appendChild(el("h2", {}, ["章を選ぶ"]));
    }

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

  // One row/card for a question set: resume (if saved), start from #1, or pick a question.
  function setControls(list, label, key) {
    var s = sessions[key];
    var btns = el("div", { class: "row-actions" });
    if (s) {
      btns.appendChild(el("button", { class: "primary", onclick: function () { resumeSession(key); } }, ["▶ 続きから（" + sessionText(s) + "）"]));
      btns.appendChild(el("button", { onclick: function () { startQuiz(list, label, key, 0); } }, ["最初から"]));
    } else {
      btns.appendChild(el("button", { class: "primary", onclick: function () { startQuiz(list, label, key, 0); } }, ["1問目から"]));
    }
    btns.appendChild(el("button", { onclick: function () { openPick(list, label, key); } }, ["問題を選んで開始"]));
    return btns;
  }

  function renderChapter() {
    var c = chapters[state.chapter];
    var chName = state.chapter;
    var wrap = el("div");
    wrap.appendChild(el("div", { class: "toprow" }, [
      el("button", { onclick: function () { state.view = "home"; render(); } }, ["← 戻る"]),
    ]));
    wrap.appendChild(el("h1", {}, [chName]));
    wrap.appendChild(el("p", { class: "lead" }, [c.all.length + " 問"]));

    var done = c.all.filter(function (q) { return progress[q.id]; }).length;
    wrap.appendChild(el("div", { class: "card" }, [
      el("div", { class: "chapter-title" }, ["📘 この章をすべて解く"]),
      el("div", { class: "chapter-meta" }, [c.all.length + " 問" + (done ? " ・ " + done + "済" : "")]),
      setControls(c.all, chName, chapterKey(chName))
    ]));

    var list = el("div", { class: "section-list" });
    c.sectionOrder.forEach(function (sec) {
      var qs = c.sections[sec];
      var key = sectionKey(chName, sec);
      var sdone = qs.filter(function (q) { return progress[q.id]; }).length;
      list.appendChild(el("div", { class: "section-row stacked" }, [
        el("div", { class: "row-head" }, [
          el("span", { class: "name" }, [sec]),
          el("span", { class: "count" }, [qs.length + " 問" + (sdone ? " ・ " + sdone + "済" : "")])
        ]),
        setControls(qs, sec, key)
      ]));
    });
    wrap.appendChild(el("h2", {}, ["単元別に解く"]));
    wrap.appendChild(list);

    return wrap;
  }

  function openPick(list, label, key) {
    state.pick = { list: list, label: label, key: key, back: state.view };
    state.view = "pick";
    render();
  }

  function renderPick() {
    var p = state.pick;
    var wrap = el("div");
    wrap.appendChild(el("div", { class: "toprow" }, [
      el("button", { onclick: function () { state.view = p.back; render(); } }, ["← 戻る"]),
      el("span", { class: "badge" }, [p.label])
    ]));
    wrap.appendChild(el("h1", {}, ["問題を選んで開始"]));
    wrap.appendChild(el("p", { class: "lead" }, ["タップした問題から解き始めます。（✓ 前回正解 ／ ✗ 前回不正解 ／ ・ 未解答）"]));

    var listEl = el("div", { class: "section-list" });
    p.list.forEach(function (q, i) {
      var pr = progress[q.id];
      var mark = !pr ? "・" : (pr.lastWrong ? "✗" : "✓");
      var markClass = !pr ? "" : (pr.lastWrong ? " wrong" : " correct");
      listEl.appendChild(el("div", { class: "section-row pick-row", onclick: function () { startQuiz(p.list, p.label, p.key, i); } }, [
        el("span", { class: "pick-mark" + markClass }, [mark]),
        el("span", { class: "pick-num" }, [String(i + 1)]),
        el("span", { class: "name" }, [q.question.slice(0, 48) + (q.question.length > 48 ? "…" : "")])
      ]));
    });
    wrap.appendChild(listEl);
    return wrap;
  }

  function startQuiz(list, label, key, startIdx) {
    state.view = "quiz";
    state.queue = state.shuffle ? shuffleArr(list) : list;
    state.idx = startIdx || 0;
    state.selected = null;
    state.answered = false;
    state.results = {};
    tally();
    state.mode = "normal";
    state.quizLabel = label || state.chapter;
    state.sessionKey = key || null;
    saveSession();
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
    state.results = {};
    tally();
    state.mode = "review";
    state.quizLabel = "間違えた問題の復習";
    state.sessionKey = "review";
    saveSession();
    render();
  }

  function renderQuiz() {
    var q = state.queue[state.idx];
    var wrap = el("div");

    wrap.appendChild(el("div", { class: "toprow" }, [
      el("button", {
        onclick: function () {
          saveSession();
          state.view = (state.mode === "review" || !state.chapter) ? "home" : "chapter";
          render();
        }
      }, ["← 中断して戻る（続きは保存されます）"]),
      el("span", { class: "badge" }, [state.quizLabel])
    ]));

    wrap.appendChild(el("div", { class: "progress-bar" }, [
      el("div", { style: "width:" + Math.round((state.idx / state.queue.length) * 100) + "%" })
    ]));

    wrap.appendChild(el("div", { class: "q-meta" }, [
      (state.idx + 1) + " / " + state.queue.length + "問　" + (q.section || "")
    ]));
    wrap.appendChild(el("div", { class: "q-text" }, [q.question]));

    var fig = (typeof FIGURES !== "undefined") ? FIGURES[q.id] : null;
    if (fig) {
      wrap.appendChild(el("figure", { class: "q-figure", onclick: function () { openZoom(fig); } }, [
        el("img", { src: fig, alt: "問題の図", loading: "eager" }),
        el("figcaption", {}, ["タップで拡大"])
      ]));
    }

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
      if (q.explanation || q.hint) {
        wrap.appendChild(el("div", { class: "explain-box" }, [
          el("span", { class: "label" }, ["解説"]),
          [q.hint, q.explanation].filter(Boolean).join("\n\n")
        ]));
      }
    }

    var actions = el("div", { class: "actions" });
    if (state.idx > 0) {
      actions.appendChild(el("button", {
        onclick: function () {
          state.idx--;
          state.selected = null;
          state.answered = false;
          saveSession();
          render();
        }
      }, ["← 前の問題"]));
    }
    if (!state.answered) {
      actions.appendChild(el("button", {
        class: "primary",
        disabled: state.selected == null ? "disabled" : null,
        onclick: function () {
          if (state.selected == null) return;
          state.answered = true;
          var correct = state.selected === q.answer;
          state.results[q.id] = correct;
          tally();
          markResult(q.id, correct);
          saveSession();
          render();
        }
      }, ["解答する"]));
    }
    var isLast = state.idx >= state.queue.length - 1;
    if (state.answered || !isLast) {
      actions.appendChild(el("button", {
        class: state.answered ? "primary" : null,
        onclick: function () {
          if (isLast) {
            clearSession(state.sessionKey);
            state.view = "result";
            render();
          } else {
            state.idx++;
            state.selected = null;
            state.answered = false;
            saveSession();
            render();
          }
        }
      }, [isLast ? "結果を見る" : (state.answered ? "次の問題へ" : "スキップ →")]));
    }
    wrap.appendChild(actions);

    return wrap;
  }

  // Full-screen figure viewer (pinch-zoom works natively on the image).
  function openZoom(src) {
    var overlay = el("div", { class: "zoom-overlay", onclick: function () { overlay.remove(); } }, [
      el("img", { src: src, alt: "問題の図（拡大）" }),
      el("button", { class: "zoom-close" }, ["✕ 閉じる"])
    ]);
    document.body.appendChild(overlay);
  }

  function renderResult() {
    var total = state.correctCount + state.wrongList.length;
    var rate = total ? Math.round((state.correctCount / total) * 100) : 0;
    var wrap = el("div");
    wrap.appendChild(el("h1", {}, ["結果"]));
    wrap.appendChild(el("p", { class: "lead" }, [state.quizLabel]));

    wrap.appendChild(el("div", { class: "card" }, [
      el("div", { class: "summary-line" }, [el("span", {}, ["解答数"]), el("span", {}, [total + " 問（全" + state.queue.length + "問中）"])]),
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

    var key = state.sessionKey;
    var actions = el("div", { class: "actions" });
    actions.appendChild(el("button", { class: "primary", onclick: function () { startQuiz(state.queue, state.quizLabel, key, 0); } }, ["もう一度同じ問題を解く"]));
    if (state.wrongList.length > 0) {
      actions.appendChild(el("button", { onclick: function () { startQuiz(state.wrongList, "この回の間違い直し", null, 0); } }, ["間違えた問題だけ解き直す"]));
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
    if (latestSessionKey()) state.view = "welcome";
    render();
  }
})();
