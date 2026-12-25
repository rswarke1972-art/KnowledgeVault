let allBooks = [];
let reviewsByBook = {};
let activeCategory = "All";
let activeDifficulty = "All";
let activeIdeasCategory = "None";
let activeQuestion = "";
let activeTag = "";
let searchQuery = "";
let compareIds = [];
let currentUser = null;
let authMode = "signup";
let selectedRating = 5;

const cfg = window.KV_CONFIG || {};
const supabaseClient =
  window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

const booksGrid = document.getElementById("booksGrid");
const resultsCount = document.getElementById("resultsCount");
const searchInput = document.getElementById("searchInput");
const clearFiltersBtn = document.getElementById("clearFiltersBtn");
const questionPills = document.getElementById("questionPills");
const tagCloud = document.getElementById("tagCloud");
const activeQuestionBanner = document.getElementById("activeQuestionBanner");
const difficultyFilter = document.getElementById("difficultyFilter");

document.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  await loadSession();
  setupListeners();
  const params = new URLSearchParams(window.location.search);
  const tagParam = params.get("tag");
  if (tagParam) activeTag = tagParam;
  await loadBooks();
  if (activeTag) {
    tagCloud.querySelectorAll(".tag-chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.tag === activeTag);
    });
    renderBooks();
  }
});

function initTheme() {
  const saved = localStorage.getItem("kv_theme") || "dark";
  document.body.classList.remove("dark-mode", "light-mode");
  document.body.classList.add(saved + "-mode");
  document.getElementById("themeToggle").textContent = saved === "dark" ? "🌙" : "☀️";
}

async function loadSession() {
  if (supabaseClient) {
    const { data } = await supabaseClient.auth.getUser();
    if (data && data.user) {
      currentUser = {
        id: data.user.id,
        name: data.user.user_metadata?.name || data.user.email.split("@")[0],
        email: data.user.email,
      };
    } else {
      currentUser = null;
    }
  } else {
    try {
      currentUser = JSON.parse(localStorage.getItem("kv_current_user") || "null");
    } catch {
      currentUser = null;
    }
  }
  renderAuthHeader();
}

function renderAuthHeader() {
  const slot = document.getElementById("authHeaderSlot");
  if (currentUser) {
    slot.innerHTML = `
      <span class="user-pill">👤 ${escapeHtml(currentUser.name)}</span>
      <button class="btn-ghost" onclick="logoutUser()">Log Out</button>
    `;
  } else {
    slot.innerHTML = `<button id="openAuthBtn" class="btn-gold-sm" onclick="openAuthModal('signup')">Sign Up / Log In</button>`;
  }
}

async function logoutUser() {
  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  } else {
    localStorage.removeItem("kv_current_user");
  }
  currentUser = null;
  renderAuthHeader();
}

function openAuthModal(mode = "signup") {
  authMode = mode;
  document.getElementById("authTabSignup").classList.toggle("active", mode === "signup");
  document.getElementById("authTabLogin").classList.toggle("active", mode === "login");
  document.getElementById("authNameWrap").style.display = mode === "signup" ? "block" : "none";
  document.getElementById("authTitle").textContent = mode === "signup" ? "Create Reader Account" : "Welcome Back";
  document.getElementById("authSubmitBtn").textContent = mode === "signup" ? "Create Account" : "Log In";
  document.getElementById("authError").style.display = "none";
  document.getElementById("authModal").style.display = "flex";
}

function setupListeners() {
  document.getElementById("themeToggle").addEventListener("click", () => {
    const isDark = document.body.classList.contains("dark-mode");
    const next = isDark ? "light" : "dark";
    document.body.classList.remove("dark-mode", "light-mode");
    document.body.classList.add(next + "-mode");
    localStorage.setItem("kv_theme", next);
    document.getElementById("themeToggle").textContent = next === "dark" ? "🌙" : "☀️";
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderBooks();
  });

  document.querySelectorAll("#categoryTabs .tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#categoryTabs .tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.cat;
      renderBooks();
    });
  });

  difficultyFilter.addEventListener("change", (e) => {
    activeDifficulty = e.target.value;
    renderBooks();
  });

  const shuffleBtn = document.getElementById("shuffleBtn");
  if (shuffleBtn) {
    shuffleBtn.addEventListener("click", () => {
      for (let i = allBooks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [allBooks[i], allBooks[j]] = [allBooks[j], allBooks[i]];
      }
      renderBooks();
    });
  }

  const ideasSelect = document.getElementById("ideasCategorySelect");
  if (ideasSelect) {
    ideasSelect.addEventListener("change", (e) => {
      activeIdeasCategory = e.target.value;
      activeQuestion = "";
      buildQuestionPills();
      renderBooks();
    });
  }

  clearFiltersBtn.addEventListener("click", resetAllFilters);

  document.getElementById("closeBookModal").addEventListener("click", () => {
    document.getElementById("bookModal").style.display = "none";
  });
  document.getElementById("closeCompareModal").addEventListener("click", () => {
    document.getElementById("compareModal").style.display = "none";
  });
  document.getElementById("closeAuthModal").addEventListener("click", () => {
    document.getElementById("authModal").style.display = "none";
  });

  document.getElementById("authTabSignup").addEventListener("click", () => openAuthModal("signup"));
  document.getElementById("authTabLogin").addEventListener("click", () => openAuthModal("login"));
  document.getElementById("authForm").addEventListener("submit", handleAuthSubmit);

  document.getElementById("clearCompareBtn").addEventListener("click", () => {
    compareIds = [];
    updateCompareUI();
    renderBooks();
  });
  document.getElementById("openCompareModalBtn").addEventListener("click", openCompareModal);
  document.getElementById("compareDrawerBtn").addEventListener("click", () => {
    if (compareIds.length === 2) openCompareModal();
    else alert("Select any 2 books using the '+ Compare' button on their cards.");
  });

  window.addEventListener("click", (e) => {
    if (e.target.classList.contains("modal")) e.target.style.display = "none";
  });
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("authName").value.trim();
  const email = document.getElementById("authEmail").value.trim().toLowerCase();
  const password = document.getElementById("authPassword").value;
  const errEl = document.getElementById("authError");
  errEl.style.display = "none";

  if (password.length < 6 && supabaseClient) {
    errEl.textContent = "Password must be at least 6 characters.";
    errEl.style.display = "block";
    return;
  }
  if (password.length < 4) {
    errEl.textContent = "Password must be at least 4 characters.";
    errEl.style.display = "block";
    return;
  }

  if (supabaseClient) {
    if (authMode === "signup") {
      if (!name) {
        errEl.textContent = "Please enter your name.";
        errEl.style.display = "block";
        return;
      }
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { name } },
      });
      if (error) {
        errEl.textContent = error.message;
        errEl.style.display = "block";
        return;
      }
      if (data.user && !data.session) {
        errEl.style.color = "var(--gold)";
        errEl.textContent = "Check your email to confirm your account, then log in!";
        errEl.style.display = "block";
        return;
      }
      await loadSession();
    } else {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        errEl.textContent = error.message;
        errEl.style.display = "block";
        return;
      }
      await loadSession();
    }
  } else {
    const users = JSON.parse(localStorage.getItem("kv_users") || "[]");
    if (authMode === "signup") {
      if (!name) {
        errEl.textContent = "Please enter your name.";
        errEl.style.display = "block";
        return;
      }
      if (users.some((u) => u.email === email)) {
        errEl.textContent = "An account with this email already exists. Try Log In.";
        errEl.style.display = "block";
        return;
      }
      users.push({ name, email, password });
      localStorage.setItem("kv_users", JSON.stringify(users));
      currentUser = { name, email };
      localStorage.setItem("kv_current_user", JSON.stringify(currentUser));
    } else {
      const found = users.find((u) => u.email === email && u.password === password);
      if (!found) {
        errEl.textContent = "Invalid email or password.";
        errEl.style.display = "block";
        return;
      }
      currentUser = { name: found.name, email: found.email };
      localStorage.setItem("kv_current_user", JSON.stringify(currentUser));
    }
  }

  document.getElementById("authModal").style.display = "none";
  document.getElementById("authForm").reset();
  renderAuthHeader();
}

async function loadBooks() {
  try {
    const res = await fetch("books.json");
    allBooks = await res.json();
    await loadAllReviews();
    buildQuestionPills();
    buildTagCloud();
    renderBooks();
  } catch {
    booksGrid.innerHTML = `<p class="muted">Could not load books.json. Run via a local server (e.g. python -m http.server).</p>`;
  }
}

async function loadAllReviews() {
  if (supabaseClient) {
    const { data, error } = await supabaseClient
      .from("reviews")
      .select("book_id, author_name, rating, comment, created_at")
      .order("created_at", { ascending: true });
    if (!error && data) {
      reviewsByBook = {};
      data.forEach((r) => {
        if (!reviewsByBook[r.book_id]) reviewsByBook[r.book_id] = [];
        reviewsByBook[r.book_id].push({
          author: r.author_name,
          rating: r.rating,
          comment: r.comment,
          date: new Date(r.created_at).toLocaleDateString(),
        });
      });
      return;
    }
  }
  try {
    reviewsByBook = JSON.parse(localStorage.getItem("kv_reviews") || "{}");
  } catch {
    reviewsByBook = {};
  }
}

function buildQuestionPills() {
  if (activeIdeasCategory === "None") {
    questionPills.innerHTML = `<span class="muted" style="font-size:0.83rem;">Select a topic from the dropdown above to explore questions.</span>`;
    return;
  }

  const uniqueQuestions = [];
  allBooks
    .filter((b) => b.category === activeIdeasCategory)
    .forEach((b) => (b.questions || []).forEach((q) => {
      if (!uniqueQuestions.includes(q)) uniqueQuestions.push(q);
    }));

  if (uniqueQuestions.length === 0) {
    questionPills.innerHTML = `<span class="muted" style="font-size:0.83rem;">No questions added for ${escapeHtml(activeIdeasCategory)} yet.</span>`;
    return;
  }

  questionPills.innerHTML = uniqueQuestions
    .map((q) => `<button class="q-pill" data-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
    .join("");

  questionPills.querySelectorAll(".q-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const q = pill.dataset.q;
      if (activeQuestion === q) {
        activeQuestion = "";
        pill.classList.remove("active");
      } else {
        questionPills.querySelectorAll(".q-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        activeQuestion = q;
      }
      renderBooks();
    });
  });
}

function buildTagCloud() {
  const counts = {};
  allBooks.forEach((b) => (b.tags || []).forEach((t) => {
    counts[t] = (counts[t] || 0) + 1;
  }));
  const tags = Object.keys(counts).sort((a, b) => a.localeCompare(b));
  tagCloud.innerHTML = tags
    .map((t) => `<button class="tag-chip" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`)
    .join("");

  tagCloud.querySelectorAll(".tag-chip").forEach((chip) => {
    chip.addEventListener("click", () => selectTag(chip.dataset.tag));
  });
}

function selectTag(tag) {
  activeTag = activeTag === tag ? "" : tag;
  tagCloud.querySelectorAll(".tag-chip").forEach((c) => {
    c.classList.toggle("active", c.dataset.tag === activeTag);
  });
  renderBooks();
}

function resetAllFilters() {
  activeCategory = "All";
  activeDifficulty = "All";
  activeIdeasCategory = "None";
  activeQuestion = "";
  activeTag = "";
  searchQuery = "";
  searchInput.value = "";
  difficultyFilter.value = "All";
  const ideasSelect = document.getElementById("ideasCategorySelect");
  if (ideasSelect) ideasSelect.value = "None";
  buildQuestionPills();
  document.querySelectorAll("#categoryTabs .tab").forEach((b) => b.classList.toggle("active", b.dataset.cat === "All"));
  questionPills.querySelectorAll(".q-pill").forEach((p) => p.classList.remove("active"));
  tagCloud.querySelectorAll(".tag-chip").forEach((c) => c.classList.remove("active"));
  renderBooks();
}

function getReviews(bookId) {
  return reviewsByBook[bookId] || [];
}

function getRatingSummary(bookId) {
  const revs = getReviews(bookId);
  if (revs.length === 0) return { avg: null, count: 0 };
  const avg = (revs.reduce((s, r) => s + r.rating, 0) / revs.length).toFixed(1);
  return { avg, count: revs.length };
}

function getFilteredBooks() {
  return allBooks.filter((b) => {
    if (activeCategory !== "All" && b.category !== activeCategory) return false;
    if (activeDifficulty !== "All" && b.difficulty !== activeDifficulty) return false;
    if (activeQuestion && !(b.questions || []).includes(activeQuestion)) return false;
    if (activeTag && !(b.tags || []).includes(activeTag)) return false;
    if (searchQuery) {
      const hay = [b.title, b.author, b.category, b.coreThesis, ...(b.tags || []), ...(b.questions || []), ...(b.keyIdeas || [])]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });
}

function renderBooks() {
  const filtered = getFilteredBooks();
  const hasFilter =
    activeCategory !== "All" || activeDifficulty !== "All" || activeQuestion !== "" || activeTag !== "" || searchQuery !== "";

  clearFiltersBtn.style.display = hasFilter ? "inline-block" : "none";

  if (activeQuestion) {
    activeQuestionBanner.style.display = "block";
    activeQuestionBanner.innerHTML = `Showing <strong>${filtered.length}</strong> book(s) answering: <em>"${escapeHtml(activeQuestion)}"</em>`;
  } else {
    activeQuestionBanner.style.display = "none";
  }

  resultsCount.textContent = `Showing ${filtered.length} of ${allBooks.length} curated books` + (activeTag ? ` (tag: #${activeTag})` : "");

  if (allBooks.length === 0) {
    booksGrid.innerHTML = `<p class="muted">The vault is empty and ready for your first curated book!</p>`;
    return;
  }

  if (filtered.length === 0) {
    booksGrid.innerHTML = `<p class="muted">No books match those filters. Click "Reset" to view the full vault.</p>`;
    return;
  }

  booksGrid.innerHTML = filtered
    .map((book) => {
      const isSelected = compareIds.includes(book.id);
      const { avg, count } = getRatingSummary(book.id);
      const ratingText = avg ? `★ ${avg} (${count} review${count > 1 ? "s" : ""})` : "☆ No reader ratings yet";
      const coverHtml = book.cover
        ? `<img src="${escapeHtml(book.cover)}" alt="${escapeHtml(book.title)} cover">`
        : `<div class="cover-fallback" style="background:${book.coverColor || "#223044"}">
             <span class="cf-cat">${escapeHtml(book.category)}</span>
             <span class="cf-title">${escapeHtml(book.title)}</span>
           </div>`;

      const tagsHtml = (book.tags || [])
        .slice(0, 4)
        .map((t) => `<span class="mini-tag" onclick="selectTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`)
        .join("");

      const bookUrl = `book.html?id=${encodeURIComponent(book.id)}`;
      return `
        <article class="book-card">
          <div class="card-top">
            <a href="${bookUrl}" class="cover-box" style="text-decoration:none;">${coverHtml}</a>
            <div class="card-meta">
              <h4><a href="${bookUrl}" class="card-title-link">${escapeHtml(book.title)}</a></h4>
              <p class="card-author">${escapeHtml(book.author)} &bull; ${escapeHtml(book.readingTime)}</p>
              <div class="card-rating-line">${ratingText}</div>
              <div class="badges">
                <span class="badge">${escapeHtml(book.category)}</span>
                <span class="badge level-${escapeHtml(book.difficulty)}">${escapeHtml(book.difficulty)}</span>
              </div>
            </div>
          </div>
          <p class="card-thesis">${escapeHtml(book.coreThesis)}</p>
          <div class="card-tags">${tagsHtml}</div>
          <div class="card-actions">
            <a class="btn-analyze" style="text-decoration:none; text-align:center;" href="${bookUrl}">Before You Buy</a>
            <button class="btn-compare ${isSelected ? "selected" : ""}" onclick="toggleCompare('${escapeHtml(book.id)}')">
              ${isSelected ? "✓ Selected" : "+ Compare"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function getSimilarBooks(book, limit = 3) {
  return allBooks
    .filter((other) => other.id !== book.id)
    .map((other) => {
      let score = 0;
      (other.tags || []).forEach((t) => {
        if ((book.tags || []).includes(t)) score += 3;
      });
      (other.questions || []).forEach((q) => {
        if ((book.questions || []).includes(q)) score += 2;
      });
      if (other.category === book.category) score += 1;
      return { other, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.other);
}

function openBookModal(id) {
  const b = allBooks.find((x) => x.id === id);
  if (!b) return;

  selectedRating = 5;
  const ideasHtml = (b.keyIdeas || []).map((i) => `<li>${escapeHtml(i)}</li>`).join("");
  const tagsHtml = (b.tags || [])
    .map((t) => `<span class="mini-tag" onclick="document.getElementById('bookModal').style.display='none'; selectTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`)
    .join(" ");

  const reviews = getReviews(b.id);
  const { avg, count } = getRatingSummary(b.id);
  const reviewsListHtml = reviews.length
    ? reviews
        .slice()
        .reverse()
        .map(
          (r) => `
          <div class="review-item">
            <div class="review-item-head">
              <span class="review-author">${escapeHtml(r.author)}</span>
              <span>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)} &bull; ${escapeHtml(r.date)}</span>
            </div>
            <p class="review-text">${escapeHtml(r.comment)}</p>
          </div>`
        )
        .join("")
    : `<p class="muted">No reviews yet. Be the first reader to rate this book!</p>`;

  const reviewFormHtml = currentUser
    ? `
      <div class="review-form">
        <div class="star-picker" id="starPicker">
          ${[1, 2, 3, 4, 5]
            .map((n) => `<button type="button" class="star-btn ${n <= selectedRating ? "active" : ""}" onclick="setStarRating(${n})">${n} ★</button>`)
            .join("")}
        </div>
        <textarea id="reviewCommentInput" placeholder="Share what you liked, who should skip it, or how it helped..."></textarea>
        <button type="button" class="btn-gold-sm" onclick="submitBookReview('${escapeHtml(b.id)}')">Post Rating &amp; Review</button>
      </div>`
    : `<button type="button" class="btn-outline" onclick="openAuthModal('signup')">Sign Up / Log In to Rate &amp; Comment</button>`;

  const recs = getSimilarBooks(b, 3);
  const recsHtml = recs
    .map(
      (r) => `
      <div class="rec-card" onclick="openBookModal('${escapeHtml(r.id)}')">
        <h5>${escapeHtml(r.title)}</h5>
        <p>${escapeHtml(r.author)} &bull; ${escapeHtml(r.difficulty)}</p>
        <p style="margin-top:5px;">${escapeHtml(r.coreThesis.slice(0, 92))}...</p>
      </div>`
    )
    .join("");

  document.getElementById("bookModalBody").innerHTML = `
    <div class="modal-header">
      <h2>${escapeHtml(b.title)}</h2>
      <p class="muted">${escapeHtml(b.author)} &bull; ${escapeHtml(b.category)} &bull; ${escapeHtml(b.difficulty)} (${escapeHtml(b.readingTime)}, ${b.pages} pages)</p>
      <div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">${tagsHtml}</div>
    </div>

    <div class="detail-block">
      <h4>Core Thesis</h4>
      <p>${escapeHtml(b.coreThesis)}</p>
    </div>

    <div class="detail-block">
      <h4>Key Ideas Inside</h4>
      <ul>${ideasHtml}</ul>
    </div>

    <div class="verdict-grid">
      <div class="detail-block">
        <h4>✓ Best For</h4>
        <p>${escapeHtml(b.bestFor)}</p>
      </div>
      <div class="detail-block">
        <h4>✕ Skip If</h4>
        <p>${escapeHtml(b.skipIf)}</p>
      </div>
    </div>

    <div class="buy-row">
      <span class="muted">${b.publicDomain ? "Public Domain Classic" : "Copyrighted Edition — Affiliate / Store Link"}</span>
      <a class="buy-link" href="${escapeHtml(b.buyUrl)}" target="_blank" rel="noopener noreferrer">Check Price &amp; Buy &rarr;</a>
    </div>

    <div class="detail-block reviews-section">
      <div class="reviews-head">
        <h4>Reader Ratings &amp; Comments</h4>
        <span style="font-size:0.85rem; color:var(--gold); font-weight:600;">${avg ? `★ ${avg} / 5 (${count})` : "Not yet rated"}</span>
      </div>
      ${reviewFormHtml}
      <div style="margin-top:10px;">${reviewsListHtml}</div>
    </div>

    <div class="recs-section">
      <h4>If You're Considering This, Also Compare:</h4>
      <div class="recs-grid">${recsHtml}</div>
    </div>
  `;

  document.getElementById("bookModal").style.display = "flex";
}

function setStarRating(n) {
  selectedRating = n;
  document.querySelectorAll("#starPicker .star-btn").forEach((btn, idx) => {
    btn.classList.toggle("active", idx + 1 <= n);
  });
}

async function submitBookReview(bookId) {
  if (!currentUser) {
    openAuthModal("signup");
    return;
  }
  const comment = document.getElementById("reviewCommentInput").value.trim();
  if (!comment) {
    alert("Please write a short comment before posting.");
    return;
  }
  if (supabaseClient) {
    const { error } = await supabaseClient.from("reviews").insert({
      book_id: bookId,
      user_id: currentUser.id,
      author_name: currentUser.name,
      rating: selectedRating,
      comment,
    });
    if (error) {
      alert("Could not post review: " + error.message);
      return;
    }
    await loadAllReviews();
  } else {
    if (!reviewsByBook[bookId]) reviewsByBook[bookId] = [];
    reviewsByBook[bookId].push({
      author: currentUser.name,
      rating: selectedRating,
      comment,
      date: new Date().toLocaleDateString(),
    });
    localStorage.setItem("kv_reviews", JSON.stringify(reviewsByBook));
  }
  openBookModal(bookId);
  renderBooks();
}

function toggleCompare(id) {
  if (compareIds.includes(id)) {
    compareIds = compareIds.filter((x) => x !== id);
  } else {
    if (compareIds.length >= 2) compareIds.shift();
    compareIds.push(id);
  }
  updateCompareUI();
  renderBooks();
}

function updateCompareUI() {
  document.getElementById("compareCount").textContent = compareIds.length;
  const bar = document.getElementById("compareBar");
  const openBtn = document.getElementById("openCompareModalBtn");
  const namesEl = document.getElementById("compareSelectedNames");

  if (compareIds.length === 0) {
    bar.style.display = "none";
    return;
  }

  bar.style.display = "block";
  const selectedBooks = compareIds.map((id) => allBooks.find((b) => b.id === id)).filter(Boolean);
  namesEl.textContent =
    selectedBooks.length === 1
      ? `Selected: ${selectedBooks[0].title} — pick 1 more book to compare`
      : `Comparing: ${selectedBooks[0].title} vs. ${selectedBooks[1].title}`;
  openBtn.disabled = selectedBooks.length !== 2;
}

function openCompareModal() {
  const [a, b] = compareIds.map((id) => allBooks.find((x) => x.id === id));
  if (!a || !b) return;

  document.getElementById("compareModalBody").innerHTML = `
    <div class="modal-header">
      <h2>Side-by-Side Comparison</h2>
      <p class="muted">Decide which book fits your current goal and reading level.</p>
    </div>
    <table class="compare-table">
      <thead>
        <tr>
          <th>Criteria</th>
          <th>${escapeHtml(a.title)}</th>
          <th>${escapeHtml(b.title)}</th>
        </tr>
      </thead>
      <tbody>
        <tr><th>Author</th><td>${escapeHtml(a.author)}</td><td>${escapeHtml(b.author)}</td></tr>
        <tr><th>Difficulty</th><td>${escapeHtml(a.difficulty)}</td><td>${escapeHtml(b.difficulty)}</td></tr>
        <tr><th>Style</th><td>${escapeHtml(a.style)}</td><td>${escapeHtml(b.style)}</td></tr>
        <tr><th>Reading Time</th><td>${escapeHtml(a.readingTime)} (${a.pages}p)</td><td>${escapeHtml(b.readingTime)} (${b.pages}p)</td></tr>
        <tr><th>Core Thesis</th><td>${escapeHtml(a.coreThesis)}</td><td>${escapeHtml(b.coreThesis)}</td></tr>
        <tr><th>Best For</th><td>${escapeHtml(a.bestFor)}</td><td>${escapeHtml(b.bestFor)}</td></tr>
        <tr><th>Skip If</th><td>${escapeHtml(a.skipIf)}</td><td>${escapeHtml(b.skipIf)}</td></tr>
        <tr>
          <th>Buy</th>
          <td><a class="buy-link" href="${escapeHtml(a.buyUrl)}" target="_blank" rel="noopener noreferrer">View Book &rarr;</a></td>
          <td><a class="buy-link" href="${escapeHtml(b.buyUrl)}" target="_blank" rel="noopener noreferrer">View Book &rarr;</a></td>
        </tr>
      </tbody>
    </table>
  `;
  document.getElementById("compareModal").style.display = "flex";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
