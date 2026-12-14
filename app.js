/* WestConnect
 * One class board. Posts, reactions, pins, search, and a copy-to-group digest.
 *
 * Two backends, same code:
 *  - local      : everything in localStorage. Works offline, one phone only. Default.
 *  - firestore  : fill in firebase-config.js and it becomes a shared, live board.
 */

(function () {
  "use strict";

  var BOARDS = [
    { id: "announcements", label: "Announcements" },
    { id: "homework", label: "Homework" },
    { id: "matches", label: "Matches" },
    { id: "lostfound", label: "Lost & found" },
    { id: "general", label: "General" }
  ];

  var REACTIONS = ["👍", "😂", "❤️", "😮"];

  var el = function (id) { return document.getElementById(id); };

  var state = {
    board: BOARDS[0].id,
    posts: [],
    query: "",
    profile: { name: "", uid: "", classCode: "" },
    backend: "local",
    unsub: null,
    firestore: null,
    fs: null,
    ready: false
  };

  function loadProfile() {
    try {
      var raw = localStorage.getItem("wc.profile");
      if (raw) {
        var p = JSON.parse(raw);
        state.profile = {
          name: p.name || "",
          uid: p.uid || "",
          classCode: p.classCode || ""
        };
      }
    } catch (e) { /* ignore */ }
    if (!state.profile.uid) {
      state.profile.uid = "u-" + Math.random().toString(36).slice(2, 10);
      saveProfile();
    }
  }

  function saveProfile() {
    try { localStorage.setItem("wc.profile", JSON.stringify(state.profile)); } catch (e) { /* ignore */ }
    paintWho();
  }

  function paintWho() {
    var name = state.profile.name;
    el("whoami").textContent = name
      ? name + (state.backend === "firestore" ? " - live" : " - on this phone")
      : "not signed in yet";
  }

  function localKey(board) { return "wc.posts." + board; }

  function localRead(board) {
    try {
      var raw = localStorage.getItem(localKey(board));
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function localWrite(board, posts) {
    try { localStorage.setItem(localKey(board), JSON.stringify(posts.slice(0, 300))); } catch (e) { /* ignore */ }
  }

  function hasFirebaseConfig() {
    var c = window.WESTCONNECT_FIREBASE;
    return !!(c && c.apiKey && c.projectId && c.apiKey.indexOf("PASTE") === -1);
  }

  async function initFirestore() {
    var config = window.WESTCONNECT_FIREBASE;
    var base = "https://www.gstatic.com/firebasejs/10.12.2/";
    var appMod = await import(base + "firebase-app.js");
    var authMod = await import(base + "firebase-auth.js");
    var fsMod = await import(base + "firebase-firestore.js");

    var app = appMod.initializeApp(config);
    var auth = authMod.getAuth(app);
    await authMod.signInAnonymously(auth);
    var db = fsMod.getFirestore(app);

    state.firestore = db;
    state.fs = {
      collection: fsMod.collection,
      query: fsMod.query,
      where: fsMod.where,
      orderBy: fsMod.orderBy,
      limit: fsMod.limit,
      onSnapshot: fsMod.onSnapshot,
      addDoc: fsMod.addDoc,
      updateDoc: fsMod.updateDoc,
      deleteDoc: fsMod.deleteDoc,
      doc: fsMod.doc,
      serverTimestamp: fsMod.serverTimestamp
    };
    state.backend = "firestore";
  }

  function watchBoard(board) {
    if (state.unsub) { state.unsub(); state.unsub = null; }
    state.posts = [];

    if (state.backend === "firestore" && state.fs) {
      var fs = state.fs;
      var q = fs.query(
        fs.collection(state.firestore, "posts"),
        fs.where("board", "==", board),
        fs.orderBy("createdAt", "desc"),
        fs.limit(120)
      );
      state.unsub = fs.onSnapshot(q, function (snap) {
        state.posts = snap.docs.map(function (d) {
          var data = d.data() || {};
          return {
            id: d.id,
            board: data.board || board,
            text: data.text || "",
            author: data.author || "someone",
            uid: data.uid || "",
            pinned: !!data.pinned,
            reactions: data.reactions || {},
            createdAt: data.createdAt && data.createdAt.toMillis ? data.createdAt.toMillis() : Date.now()
          };
        });
        render();
      }, function (err) {
        toast("Live connection failed: " + (err && err.message ? err.message : "unknown"));
        state.backend = "local";
        watchBoard(board);
      });
    } else {
      state.posts = localRead(board);
      render();
    }
  }

  function requireName() {
    if (state.profile.name) return true;
    openSettings();
    toast("Put your name in first, so the class knows who posted");
    return false;
  }

  async function addPost() {
    var text = el("composerText").value.trim();
    if (!text || !requireName()) return;

    var post = {
      board: state.board,
      text: text,
      author: state.profile.name,
      uid: state.profile.uid,
      pinned: false,
      reactions: {},
      createdAt: Date.now()
    };

    el("sendBtn").disabled = true;

    if (state.backend === "firestore" && state.fs) {
      try {
        var payload = {
          board: post.board,
          text: post.text,
          author: post.author,
          uid: post.uid,
          pinned: false,
          reactions: {},
          createdAt: state.fs.serverTimestamp(),
          className: state.profile.classCode || ""
        };
        await state.fs.addDoc(state.fs.collection(state.firestore, "posts"), payload);
        el("composerText").value = "";
        updateCount();
        toast("Posted");
        return;
      } catch (err) {
        toast("Could not post: " + (err && err.message ? err.message : "unknown"));
      } finally {
        updateCount();
      }
    }

    var posts = localRead(post.board);
    posts.unshift(post);
    localWrite(post.board, posts);
    state.posts = posts;
    el("composerText").value = "";
    updateCount();
    render();
    toast("Posted");
  }

  async function toggleReaction(post, emoji) {
    if (!requireName()) return;
    var mine = post.reactions && post.reactions[state.profile.uid];
    var next = mine === emoji ? null : emoji;

    if (state.backend === "firestore" && state.fs) {
      try {
        var ref = state.fs.doc(state.firestore, "posts", post.id);
        var update = {};
        update["reactions." + state.profile.uid] = next;
        await state.fs.updateDoc(ref, update);
        return;
      } catch (err) {
        toast("Could not react: " + (err && err.message ? err.message : "unknown"));
        return;
      }
    }

    var posts = localRead(state.board).map(function (p) {
      if (p.id !== post.id) return p;
      var r = Object.assign({}, p.reactions || {});
      if (next) r[state.profile.uid] = next; else delete r[state.profile.uid];
      return Object.assign({}, p, { reactions: r });
    });
    localWrite(state.board, posts);
    state.posts = posts;
    render();
  }

  async function togglePin(post) {
    if (post.uid !== state.profile.uid) { toast("Only the author can pin a post"); return; }
    if (state.backend === "firestore" && state.fs) {
      try {
        await state.fs.updateDoc(state.fs.doc(state.firestore, "posts", post.id), { pinned: !post.pinned });
        return;
      } catch (err) {
        toast("Could not pin: " + (err && err.message ? err.message : "unknown"));
        return;
      }
    }
    var posts = localRead(state.board).map(function (p) {
      return p.id === post.id ? Object.assign({}, p, { pinned: !p.pinned }) : p;
    });
    localWrite(state.board, posts);
    state.posts = posts;
    render();
  }

  async function removePost(post) {
    if (post.uid !== state.profile.uid) { toast("Only the author can delete a post"); return; }
    if (!confirm("Delete this post?")) return;

    if (state.backend === "firestore" && state.fs) {
      try {
        await state.fs.deleteDoc(state.fs.doc(state.firestore, "posts", post.id));
        return;
      } catch (err) {
        toast("Could not delete: " + (err && err.message ? err.message : "unknown"));
        return;
      }
    }
    var posts = localRead(state.board).filter(function (p) { return p.id !== post.id; });
    localWrite(state.board, posts);
    state.posts = posts;
    render();
  }

  function copyDigest() {
    var start = new Date();
    start.setHours(0, 0, 0, 0);
    var today = state.posts
      .filter(function (p) { return p.createdAt >= start.getTime(); })
      .slice()
      .reverse();
    if (!today.length) { toast("Nothing posted today"); return; }
    var lines = today.map(function (p) {
      return "- " + p.author + ": " + p.text.replace(/\n+/g, " ");
    });
    var text = "WestConnect, " + new Date().toDateString() + " (" + boardLabel(state.board) + ")\n" + lines.join("\n");

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast("Copied, paste it in the group");
      }).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); toast("Copied"); } catch (e) { toast("Copy failed"); }
    document.body.removeChild(ta);
  }

  function boardLabel(id) {
    for (var i = 0; i < BOARDS.length; i++) if (BOARDS[i].id === id) return BOARDS[i].label;
    return id;
  }

  function relTime(ms) {
    var diff = Date.now() - ms;
    var min = Math.round(diff / 60000);
    if (min < 1) return "now";
    if (min < 60) return min + "m";
    var hrs = Math.round(min / 60);
    if (hrs < 24) return hrs + "h";
    var d = new Date(ms);
    return d.toLocaleDateString(undefined, { weekday: "short" }) + " " +
      d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }

  function renderBoards() {
    var nav = el("boards");
    nav.innerHTML = "";
    BOARDS.forEach(function (b) {
      var btn = document.createElement("button");
      btn.className = "tab";
      btn.type = "button";
      btn.textContent = b.label;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", b.id === state.board ? "true" : "false");
      btn.addEventListener("click", function () {
        state.board = b.id;
        el("searchInput").value = "";
        state.query = "";
        renderBoards();
        watchBoard(b.id);
      });
      nav.appendChild(btn);
    });
  }

  function render() {
    var feed = el("feed");
    feed.innerHTML = "";

    var list = state.posts.slice().sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return b.createdAt - a.createdAt;
    });

    if (state.query) {
      var q = state.query.toLowerCase();
      list = list.filter(function (p) {
        return (p.text || "").toLowerCase().indexOf(q) >= 0 ||
          (p.author || "").toLowerCase().indexOf(q) >= 0;
      });
    }

    if (!list.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.innerHTML = state.query
        ? "<b>Nothing matches that</b>Try fewer words."
        : "<b>Nothing here yet</b>Be the first: post the homework, a match score, or the thing you lost.";
      feed.appendChild(empty);
      return;
    }

    list.forEach(function (post) { feed.appendChild(renderPost(post)); });
  }

  function renderPost(post) {
    var card = document.createElement("article");
    card.className = "post" + (post.pinned ? " pinned" : "");

    var top = document.createElement("div");
    top.className = "post-top";
    var who = document.createElement("span");
    who.className = "who";
    who.textContent = (post.pinned ? "pinned - " : "") + (post.author || "someone") +
      (post.uid === state.profile.uid ? " (you)" : "");
    var when = document.createElement("span");
    when.className = "when";
    when.textContent = relTime(post.createdAt);
    top.appendChild(who);
    top.appendChild(when);

    var body = document.createElement("div");
    body.className = "text";
    body.textContent = post.text || "";

    var foot = document.createElement("div");
    foot.className = "post-foot";

    var counts = {};
    Object.keys(post.reactions || {}).forEach(function (uid) {
      var emoji = post.reactions[uid];
      if (!emoji) return;
      counts[emoji] = (counts[emoji] || 0) + 1;
    });

    REACTIONS.forEach(function (emoji) {
      var mine = post.reactions && post.reactions[state.profile.uid] === emoji;
      var chip = document.createElement("button");
      chip.className = "chip";
      chip.type = "button";
      chip.setAttribute("data-on", mine ? "1" : "0");
      chip.textContent = emoji + (counts[emoji] ? " " + counts[emoji] : "");
      chip.addEventListener("click", function () { toggleReaction(post, emoji); });
      foot.appendChild(chip);
    });

    var gap = document.createElement("span");
    gap.className = "spacer";
    foot.appendChild(gap);

    if (post.uid === state.profile.uid) {
      var pin = document.createElement("button");
      pin.className = "chip ghost";
      pin.type = "button";
      pin.textContent = post.pinned ? "Unpin" : "Pin";
      pin.addEventListener("click", function () { togglePin(post); });
      foot.appendChild(pin);

      var del = document.createElement("button");
      del.className = "chip ghost";
      del.type = "button";
      del.textContent = "Delete";
      del.addEventListener("click", function () { removePost(post); });
      foot.appendChild(del);
    }

    card.appendChild(top);
    card.appendChild(body);
    card.appendChild(foot);
    return card;
  }

  function modeBanner() {
    var host = el("modeBanner");
    host.innerHTML = "";
    if (state.backend === "firestore") return;
    var div = document.createElement("div");
    div.className = "banner";
    div.textContent = "Local mode: posts are saved on this phone only. Add the Firebase keys to firebase-config.js and everyone in the class sees the same board.";
    host.appendChild(div);
  }

  function updateCount() {
    var len = el("composerText").value.length;
    el("count").textContent = String(len);
    el("sendBtn").disabled = len === 0;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = el("toast");
    t.textContent = msg;
    t.setAttribute("data-open", "1");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.removeAttribute("data-open"); }, 2400);
  }

  function openSettings() {
    el("nameInput").value = state.profile.name;
    el("classCode").value = state.profile.classCode;
    el("settingsSheet").setAttribute("data-open", "1");
  }

  function closeSettings() {
    el("settingsSheet").removeAttribute("data-open");
  }

  function wire() {
    el("composerText").addEventListener("input", updateCount);

    el("sendBtn").addEventListener("click", function () { addPost(); });

    el("composerText").addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") addPost();
    });

    el("settingsBtn").addEventListener("click", openSettings);
    el("closeSettings").addEventListener("click", closeSettings);

    el("settingsSheet").addEventListener("click", function (e) {
      if (e.target === el("settingsSheet")) closeSettings();
    });

    el("saveSettings").addEventListener("click", function () {
      var name = el("nameInput").value.trim().slice(0, 24);
      if (!name) { toast("A name is needed"); return; }
      state.profile.name = name;
      state.profile.classCode = el("classCode").value.trim().slice(0, 32);
      saveProfile();
      closeSettings();
      toast("Saved");
    });

    el("copyDigest").addEventListener("click", function () {
      copyDigest();
      closeSettings();
    });

    el("searchInput").addEventListener("input", function (e) {
      state.query = e.target.value.trim();
      render();
    });

    setInterval(function () { render(); }, 60000);
  }

  async function start() {
    loadProfile();
    renderBoards();
    wire();
    updateCount();

    if (hasFirebaseConfig()) {
      try {
        await initFirestore();
        state.ready = true;
        toast("Live board connected");
      } catch (err) {
        state.backend = "local";
        toast("Live board unavailable, staying on this phone");
      }
    }

    paintWho();
    modeBanner();
    watchBoard(state.board);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
