let allBooks = [];
let currentBook = null;
let bookReviews = [];
let currentUser = null;
let authMode = "signup";
let selectedRating = 5;

const cfg = window.KV_CONFIG || {};
const supabaseClient =
  window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

document.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  await loadSession();
  setupListeners();
  await loadBookPage();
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
  if (supabaseClient) await supabaseClient.auth.signOut();
  else localStorage.removeItem("kv_current_user");
  currentUser = null;
  renderAuthHeader();
  renderPage();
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

  document.getElementById("closeAuthModal").addEventListener("click", () => {
    document.getElementById("authModal").style.display = "none";
  });
  document.getElementById("authTabSignup").addEventListener("click", () => openAuthModal("signup"));
  document.getElementById("authTabLogin").addEventListener("click", () => openAuthModal("login"));
  document.getElementById("authForm").addEventListener("submit", handleAuthSubmit);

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
  renderPage();
}

async function loadBookPage() {
  const params = new URLSearchParams(window.location.search);
  const bookId = params.get("id");

  try {
    const res = await fetch("books.json");
    allBooks = await res.json();
    currentBook = allBooks.find((b) => b.id === bookId) || allBooks[0];
    if (!currentBook) {
      document.getElementById("bookPageContent").innerHTML = `<p class="muted">Book not found.</p>`;
      return;
    }
    document.title = `${currentBook.title} — KnowledgeVault`;
    await loadReviewsForBook(currentBook.id);
    renderPage();
  } catch {
    document.getElementById("bookPageContent").innerHTML = `<p class="muted">Could not load book data.</p>`;
  }
}

async function loadReviewsForBook(bookId) {
  if (supabaseClient) {
    const { data, error } = await supabaseClient
      .from("reviews")
      .select("author_name, rating, comment, created_at")
      .eq("book_id", bookId)
      .order("created_at", { ascending: true });
    if (!error && data) {
      bookReviews = data.map((r) => ({
        author: r.author_name,
        rating: r.rating,
        comment: r.comment,
        date: new Date(r.created_at).toLocaleDateString(),
      }));
      return;
    }
  }
  try {
    const all = JSON.parse(localStorage.getItem("kv_reviews") || "{}");
    bookReviews = all[bookId] || [];
  } catch {
    bookReviews = [];
  }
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

function renderPage() {
  const b = currentBook;
  if (!b) return;

  const avg = bookReviews.length
    ? (bookReviews.reduce((s, r) => s + r.rating, 0) / bookReviews.length).toFixed(1)
    : null;

  const coverHtml = b.cover
    ? `<img src="${escapeHtml(b.cover)}" alt="${escapeHtml(b.title)} cover">`
    : `<div class="cover-fallback cover-fallback-lg" style="background:${b.coverColor || "#223044"}">
         <span class="cf-cat">${escapeHtml(b.category)}</span>
         <span class="cf-title">${escapeHtml(b.title)}</span>
       </div>`;

  const tagsHtml = (b.tags || [])
    .map((t) => `<a class="mini-tag" style="text-decoration:none;" href="index.html?tag=${encodeURIComponent(t)}">#${escapeHtml(t)}</a>`)
    .join(" ");

  const ideasHtml = (b.keyIdeas || []).map((i) => `<li>${escapeHtml(i)}</li>`).join("");

  const reviewsListHtml = bookReviews.length
    ? bookReviews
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
      <a class="rec-card" style="text-decoration:none; color:inherit;" href="book.html?id=${encodeURIComponent(r.id)}">
        <h5>${escapeHtml(r.title)}</h5>
        <p>${escapeHtml(r.author)} &bull; ${escapeHtml(r.difficulty)}</p>
        <p style="margin-top:6px;">${escapeHtml(r.coreThesis.slice(0, 96))}...</p>
      </a>`
    )
    .join("");

  document.getElementById("bookPageContent").innerHTML = `
    <div class="breadcrumb">
      <a href="index.html">&larr; Back to KnowledgeVault</a>
      <span>/</span>
      <span>${escapeHtml(b.category)}</span>
      <span>/</span>
      <span>${escapeHtml(b.title)}</span>
    </div>

    <!-- SECTION 1: COVER + FULL BOOK DETAILS + DIRECT BUY LINK -->
    <section class="book-hero-layout">
      <aside class="book-hero-left">
        <div class="cover-box-lg">${coverHtml}</div>
        <div class="quick-stats">
          <div><span>Level</span><strong>${escapeHtml(b.difficulty)}</strong></div>
          <div><span>Style</span><strong>${escapeHtml(b.style)}</strong></div>
          <div><span>Read Time</span><strong>${escapeHtml(b.readingTime)}</strong></div>
          <div><span>Length</span><strong>${b.pages} pages</strong></div>
          <div><span>Rating</span><strong>${avg ? `★ ${avg} (${bookReviews.length})` : "No ratings"}</strong></div>
        </div>
      </aside>

      <div class="book-hero-right">
        <div class="badges" style="margin-bottom:10px;">
          <span class="badge">${escapeHtml(b.category)}</span>
          <span class="badge level-${escapeHtml(b.difficulty)}">${escapeHtml(b.difficulty)}</span>
          <span class="badge">${b.publicDomain ? "Public Domain Classic" : "Modern Edition"}</span>
        </div>
        <h2 class="book-page-title">${escapeHtml(b.title)}</h2>
        <p class="book-page-author">by <strong>${escapeHtml(b.author)}</strong> (${b.year < 0 ? `${Math.abs(b.year)} BC` : b.year})</p>
        <div style="margin:10px 0 18px; display:flex; gap:6px; flex-wrap:wrap;">${tagsHtml}</div>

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

        <div class="buy-cta-card">
          <div>
            <strong>Ready to get this book?</strong>
            <p class="muted">${b.publicDomain ? "Available as print editions or free public-domain copies." : "Check current pricing and editions on the store."}</p>
          </div>
          <a class="buy-link" href="${escapeHtml(b.buyUrl)}" target="_blank" rel="noopener noreferrer">Check Price &amp; Buy &rarr;</a>
        </div>
      </div>
    </section>

    <!-- SECTION 2: READER RATINGS & COMMENTS -->
    <section class="detail-block reviews-section" style="margin-top:26px;">
      <div class="reviews-head">
        <h4>Reader Ratings &amp; Comments</h4>
        <span style="font-size:0.9rem; color:var(--gold); font-weight:600;">${avg ? `★ ${avg} / 5 (${bookReviews.length} review${bookReviews.length > 1 ? "s" : ""})` : "Not yet rated"}</span>
      </div>
      ${reviewFormHtml}
      <div style="margin-top:12px;">${reviewsListHtml}</div>
    </section>

    <!-- SECTION 3: RECOMMENDED SIMILAR BOOKS -->
    <section class="recs-section" style="margin-top:26px;">
      <h4>If You're Considering This, Also Compare:</h4>
      <div class="recs-grid">${recsHtml}</div>
    </section>
  `;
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
    await loadReviewsForBook(bookId);
  } else {
    const all = JSON.parse(localStorage.getItem("kv_reviews") || "{}");
    if (!all[bookId]) all[bookId] = [];
    all[bookId].push({
      author: currentUser.name,
      rating: selectedRating,
      comment,
      date: new Date().toLocaleDateString(),
    });
    localStorage.setItem("kv_reviews", JSON.stringify(all));
    bookReviews = all[bookId];
  }
  renderPage();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
