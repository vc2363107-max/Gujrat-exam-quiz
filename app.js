const STORAGE_KEY = "gujarat_exam_portal_gu_v2";

// phase: 0 = 7:00-9:00 (ટેસ્ટ ચાલુ), 1 = 9:00-11:00 (રિઝલ્ટ પ્રક્રિયા), 2 = 11:00 પછી (ટોપ ૩ જાહેર)
const state = {
  dayOffset: 0,
  phase: 0,
  windowRemainingSec: 7200,
  currentUser: null, // { name, phone }
  usersData: {}, // phone -> { points, submissions, history }
  customDailyPapers: {}, // `${dayKey}:${examId}` -> questions[]
  geminiKey: "",
  activeQuiz: null
};

function getDayKey() {
  const d = new Date();
  d.setDate(d.getDate() + state.dayOffset);
  return d.toISOString().slice(0, 10);
}

function getFormattedDate() {
  const d = new Date();
  d.setDate(d.getDate() + state.dayOffset);
  return d.toLocaleDateString("gu-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

function getCurrentUserRecord() {
  if (!state.currentUser) return null;
  const phone = state.currentUser.phone;
  if (!state.usersData[phone]) {
    state.usersData[phone] = { points: 0, submissions: {}, history: [] };
  }
  return state.usersData[phone];
}

function saveState() {
  const toSave = {
    dayOffset: state.dayOffset,
    phase: state.phase,
    windowRemainingSec: state.windowRemainingSec,
    currentUser: state.currentUser,
    usersData: state.usersData,
    customDailyPapers: state.customDailyPapers,
    geminiKey: state.geminiKey
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    Object.assign(state, parsed);
  } catch {
    // ignore corrupt storage
  }
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add("hidden"), 3400);
}

function formatClock(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function getDailyQuestions(exam) {
  const key = `${getDayKey()}:${exam.id}`;
  if (state.customDailyPapers[key]?.length) {
    return state.customDailyPapers[key];
  }
  const list = [...exam.questions];
  const shift = Math.abs(state.dayOffset + exam.id.length) % list.length;
  const rotated = [...list.slice(shift), ...list.slice(0, shift)];
  return rotated.slice(0, 5);
}

function renderHeaderAndSchedule() {
  const rec = getCurrentUserRecord();
  const pts = rec ? rec.points : 0;
  const rupeeVal = (pts / 10).toFixed(2);

  document.getElementById("userPointsDisplay").textContent = pts;
  document.getElementById("rewardsBalanceValue").textContent = `${pts} ★ (₹${rupeeVal})`;
  document.getElementById("todayDateDisplay").textContent = `${getFormattedDate()} • સવારે ૭:૦૦ અપડેટ`;

  const authBtn = document.getElementById("authActionBtn");
  const banner = document.getElementById("loggedUserBanner");
  if (state.currentUser) {
    authBtn.textContent = `${state.currentUser.name} (લોગઆઉટ)`;
    banner.textContent = `લોગિન: ${state.currentUser.name} (${state.currentUser.phone})`;
  } else {
    authBtn.textContent = "લોગિન કરો";
    banner.textContent = "લોગિન નથી — ટેસ્ટ આપવા લોગિન કરો";
  }

  document.getElementById("pillPhase1").classList.toggle("active-phase", state.phase === 0);
  document.getElementById("pillPhase2").classList.toggle("active-phase", state.phase === 1);
  document.getElementById("pillPhase3").classList.toggle("active-phase", state.phase === 2);

  const labelEl = document.getElementById("windowPhaseLabel");
  const timerEl = document.getElementById("resultWindowTimer");
  if (state.phase === 0) {
    labelEl.textContent = "સવારે ૭:૦૦ થી ૯:૦૦ (ટેસ્ટ ચાલુ)";
    timerEl.textContent = formatClock(state.windowRemainingSec);
  } else if (state.phase === 1) {
    labelEl.textContent = "૯:૦૦ થી ૧૧:૦૦ (રિઝલ્ટ પ્રક્રિયા)";
    timerEl.textContent = formatClock(state.windowRemainingSec);
  } else {
    labelEl.textContent = "સવારે ૧૧:૦૦ વાગ્યાનું પરિણામ";
    timerEl.textContent = "ટોપ ૩ જાહેર!";
  }
}

function renderExamGrid() {
  const grid = document.getElementById("examGrid");
  const dayKey = getDayKey();
  const rec = getCurrentUserRecord();

  grid.innerHTML = EXAMS_DATA.map((exam) => {
    const subKey = `${dayKey}:${exam.id}`;
    const done = rec?.submissions?.[subKey];
    const hasAi = Boolean(state.customDailyPapers[subKey]?.length);
    const statusText = done
      ? `સ્કોર: ${done.score}/${done.total}`
      : hasAi
      ? "જેમિની દ્વારા અપડેટ"
      : "સવારે ૭:૦૦ નું પેપર";

    const canTake = state.phase === 0;
    const btnText = !canTake
      ? "ટેસ્ટ સમય (૭ થી ૯) પૂર્ણ"
      : done
      ? "ફરી ટેસ્ટ આપો"
      : "ટેસ્ટ શરૂ કરો";

    return `
      <article class="exam-card">
        <div>
          <div class="exam-card-top">
            <span class="exam-tag">${exam.tag}</span>
            <span class="exam-status">${statusText}</span>
          </div>
          <h4 style="margin-top:10px">${exam.titleGu}</h4>
          <p style="margin-top:6px">${exam.descGu}</p>
        </div>
        <div>
          <div class="exam-meta">
            <span>૫ પ્રશ્નો</span>
            <span>૫ મિનિટ</span>
            <span>ફક્ત ગુજરાતી</span>
          </div>
          <button class="btn-primary" style="width:100%;margin-top:12px" data-start-exam="${exam.id}" ${
            canTake ? "" : "disabled"
          }>
            ${btnText}
          </button>
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-start-exam]").forEach((btn) => {
    btn.addEventListener("click", () => startExam(btn.getAttribute("data-start-exam")));
  });
}

function startExam(examId) {
  if (!state.currentUser) {
    openLoginModal();
    showToast("ટેસ્ટ આપવા માટે પહેલા લોગિન કરો.");
    return;
  }
  if (state.phase !== 0) {
    showToast("ટેસ્ટ ફક્ત સવારે ૭:૦૦ થી ૯:૦૦ દરમિયાન જ આપી શકાય છે.");
    return;
  }

  const exam = EXAMS_DATA.find((e) => e.id === examId);
  if (!exam) return;

  const questions = getDailyQuestions(exam);
  if (state.activeQuiz?.timerId) clearInterval(state.activeQuiz.timerId);

  state.activeQuiz = {
    exam,
    questions,
    index: 0,
    answers: Array(questions.length).fill(null),
    remainingSec: exam.durationSec,
    startedAt: Date.now(),
    timerId: null
  };

  document.getElementById("examGrid").classList.add("hidden");
  document.getElementById("resultBox").classList.add("hidden");
  document.getElementById("quizBox").classList.remove("hidden");

  document.getElementById("activeExamTag").textContent = exam.tag;
  document.getElementById("activeExamTitle").textContent = exam.titleGu;

  state.activeQuiz.timerId = setInterval(() => {
    state.activeQuiz.remainingSec -= 1;
    document.getElementById("quizTimer").textContent = formatClock(state.activeQuiz.remainingSec);
    if (state.activeQuiz.remainingSec <= 0) {
      submitActiveQuiz();
    }
  }, 1000);

  renderActiveQuestion();
}

function renderActiveQuestion() {
  const qz = state.activeQuiz;
  if (!qz) return;
  const item = qz.questions[qz.index];

  document.getElementById("quizProgress").textContent = `${qz.index + 1} / ${qz.questions.length}`;
  document.getElementById("quizTimer").textContent = formatClock(qz.remainingSec);
  document.getElementById("questionText").textContent = `${qz.index + 1}. ${item.q}`;

  const optionsEl = document.getElementById("optionsList");
  const letters = ["અ", "બ", "ક", "ડ"];
  optionsEl.innerHTML = item.options
    .map((opt, idx) => {
      const selected = qz.answers[qz.index] === idx ? "selected" : "";
      return `<button type="button" class="option-btn ${selected}" data-opt="${idx}">${letters[idx]}. ${opt}</button>`;
    })
    .join("");

  optionsEl.querySelectorAll("[data-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      qz.answers[qz.index] = Number(btn.getAttribute("data-opt"));
      renderActiveQuestion();
    });
  });

  document.getElementById("prevQuestionBtn").disabled = qz.index === 0;
  const isLast = qz.index === qz.questions.length - 1;
  document.getElementById("nextQuestionBtn").classList.toggle("hidden", isLast);
  document.getElementById("submitQuizBtn").classList.toggle("hidden", !isLast);
}

function submitActiveQuiz() {
  const qz = state.activeQuiz;
  if (!qz) return;
  clearInterval(qz.timerId);

  let correctCount = 0;
  let wrongCount = 0;
  qz.questions.forEach((item, i) => {
    if (qz.answers[i] === null) return;
    if (qz.answers[i] === item.answer) correctCount += 1;
    else wrongCount += 1;
  });

  // દરેક સાચા જવાબના +1 પોઈન્ટ, ખોટા જવાબના -1 પોઈન્ટ
  const netPoints = correctCount - wrongCount;
  const total = qz.questions.length;
  const accuracy = Math.round((correctCount / total) * 100);
  const timeSec = Math.max(5, Math.round((Date.now() - qz.startedAt) / 1000));
  const dayKey = getDayKey();
  const subKey = `${dayKey}:${qz.exam.id}`;

  const rec = getCurrentUserRecord();
  const isFirstToday = !rec.submissions[subKey];
  rec.submissions[subKey] = {
    name: state.currentUser.name,
    score: correctCount,
    wrong: wrongCount,
    netPoints,
    total,
    accuracy,
    timeSec
  };

  if (isFirstToday) {
    rec.points = Math.max(0, rec.points + netPoints);
    rec.history.unshift({
      date: getFormattedDate(),
      reason: `${qz.exam.titleGu} (+${correctCount} સાચા, -${wrongCount} ખોટા)`,
      delta: `${netPoints >= 0 ? "+" : ""}${netPoints} ★`
    });
  }

  saveState();
  renderHeaderAndSchedule();
  renderExamGrid();
  renderRewards();

  document.getElementById("quizBox").classList.add("hidden");
  document.getElementById("resultBox").classList.remove("hidden");

  document.getElementById("instantScoreValue").textContent = `${correctCount}/${total}`;
  document.getElementById("resultEarnedPts").textContent = `${netPoints >= 0 ? "+" : ""}${netPoints} પોઈન્ટ્સ`;
  document.getElementById("resultAccuracy").textContent = `${accuracy}%`;
  document.getElementById("resultTimeTaken").textContent = `${timeSec} સેકન્ડ`;
  document.getElementById("resultRankPreview").textContent =
    state.phase === 2 ? getUserRankLabel(qz.exam.id) : "૧૧:૦૦ વાગ્યે જાહેર";

  document.getElementById("resultSubtext").textContent =
    `${state.currentUser.name}, તમારો તુરંત સ્કોર તૈયાર છે. ૯:૦૦ વાગ્યે ટેસ્ટ બંધ થયાના ૨ કલાક બાદ (૧૧:૦૦ વાગ્યે) ટોપ ૩ વિજેતા જાહેર થશે.`;

  const reviewEl = document.getElementById("answerReviewList");
  reviewEl.innerHTML = qz.questions
    .map((item, idx) => {
      const picked = qz.answers[idx];
      const isOk = picked === item.answer;
      const pickedText = picked !== null ? item.options[picked] : "જવાબ આપ્યો નથી";
      return `
        <div class="review-item ${isOk ? "correct" : "wrong"}">
          <p>${idx + 1}. ${item.q}</p>
          <small>તમારો જવાબ: <strong>${pickedText}</strong> | સાચો જવાબ: <strong>${item.options[item.answer]}</strong></small>
          <small>${item.explain}</small>
        </div>
      `;
    })
    .join("");

  state.activeQuiz = null;
}

function buildLeaderboardForExam(exam) {
  const dayKey = getDayKey();
  const total = 5;
  const rows = SEED_PARTICIPANTS.map((p, idx) => ({
    name: p.name,
    score: p.score,
    total,
    accuracy: Math.round((p.score / total) * 100),
    timeSec: p.timeSec + ((exam.id.length + idx + state.dayOffset) % 17),
    isUser: false
  }));

  Object.entries(state.usersData).forEach(([, rec]) => {
    const sub = rec.submissions?.[`${dayKey}:${exam.id}`];
    if (sub) {
      rows.push({
        name: sub.name,
        score: sub.score,
        total: sub.total,
        accuracy: sub.accuracy,
        timeSec: sub.timeSec,
        isUser: state.currentUser && sub.name === state.currentUser.name
      });
    }
  });

  rows.sort((a, b) => b.score - a.score || a.timeSec - b.timeSec);
  return rows.slice(0, 3);
}

function getUserRankLabel(examId) {
  const exam = EXAMS_DATA.find((e) => e.id === examId);
  if (!exam) return "-";
  const top3 = buildLeaderboardForExam(exam);
  const idx = top3.findIndex((r) => r.isUser);
  if (idx === -1) return "ટોપ ૩ બહાર";
  return `રેન્ક #${idx + 1} વિજેતા`;
}

function renderWinners() {
  const filterEl = document.getElementById("winnerExamFilter");
  const currentVal = filterEl.value || "all";
  filterEl.innerHTML =
    `<option value="all">બધી પરીક્ષાઓ</option>` +
    EXAMS_DATA.map((e) => `<option value="${e.id}">${e.titleGu}</option>`).join("");
  filterEl.value = currentVal;

  const container = document.getElementById("winnersContainer");
  const selectedExams =
    currentVal === "all" ? EXAMS_DATA : EXAMS_DATA.filter((e) => e.id === currentVal);

  if (state.phase < 2) {
    const msg =
      state.phase === 0
        ? "હાલ સવારે ૭:૦૦ થી ૯:૦૦ ની ટેસ્ટ વિન્ડો ચાલુ છે. ટેસ્ટ પૂર્ણ થયાના ૨ કલાક બાદ (૧૧:૦૦ વાગ્યે) ટોપ ૩ વિજેતા અહીં જાહેર થશે."
        : "સવારે ૯:૦૦ વાગ્યે ટેસ્ટ પૂર્ણ થઈ ગયો છે. ૨ કલાકની ગણતરી ચાલુ છે — સવારે ૧૧:૦૦ વાગ્યે ટોપ ૩ વિજેતા જાહેર થશે.";
    container.innerHTML = `<div class="pending-banner">⏳ ${msg}</div>`;
    return;
  }

  const medals = ["🥇 પ્રથમ સ્થાન", "🥈 બીજું સ્થાન", "🥉 ત્રીજું સ્થાન"];
  container.innerHTML = selectedExams
    .map((exam) => {
      const top3 = buildLeaderboardForExam(exam);
      return `
        <article class="winner-exam-block">
          <div class="winner-exam-header">
            <h4>${exam.titleGu}</h4>
            <span class="exam-tag">${exam.tag} • ${getFormattedDate()}</span>
          </div>
          <div class="top3-grid">
            ${top3
              .map(
                (w, idx) => `
              <div class="podium-card rank-${idx + 1}">
                <div class="podium-rank">${medals[idx]}</div>
                <div class="podium-name">${w.name} ${w.isUser ? "⭐" : ""}</div>
                <div class="podium-meta">સાચા જવાબ: <strong>${w.score}/${w.total}</strong> (${w.accuracy}%)</div>
                <div class="podium-meta">સમય: ${w.timeSec} સેકન્ડ • ટોપ વિજેતા</div>
              </div>
            `
              )
              .join("")}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderRewards() {
  const rec = getCurrentUserRecord();
  const pts = rec ? rec.points : 0;

  const pct = Math.min(100, Math.round((pts / 1000) * 100));
  document.getElementById("rewardProgressLabel").textContent = `${pts} / 1000 પોઈન્ટ્સ`;
  document.getElementById("rewardProgressFill").style.width = `${pct}%`;
  document.getElementById("redeem100Btn").disabled = !rec || pts < 1000;

  const grid = document.getElementById("rewardsGrid");
  grid.innerHTML = REWARDS_CATALOG.map((item) => {
    const disabled = !rec || pts < item.cost ? "disabled" : "";
    return `
      <div class="reward-item">
        <div>
          <h5>${item.titleGu}</h5>
          <p style="margin-top:6px">${item.descGu}</p>
        </div>
        <div>
          <div class="reward-cost" style="margin-bottom:10px">${item.cost} ★ પોઈન્ટ્સ</div>
          <button class="btn-primary" style="width:100%" data-redeem="${item.id}" ${disabled}>રિડીમ કરો</button>
        </div>
      </div>
    `;
  }).join("");

  grid.querySelectorAll("[data-redeem]").forEach((btn) => {
    btn.addEventListener("click", () => redeemReward(btn.getAttribute("data-redeem")));
  });

  const histEl = document.getElementById("rewardHistoryList");
  const history = rec?.history || [];
  if (history.length === 0) {
    histEl.innerHTML = `<div class="history-row"><span>હજુ સુધી કોઈ પોઈન્ટ્સ હિસ્ટ્રી નથી. લોગિન કરીને ટેસ્ટ આપો!</span></div>`;
  } else {
    histEl.innerHTML = history
      .map(
        (h) => `
      <div class="history-row">
        <span><strong>${h.reason}</strong> <small style="color:#6b7280">(${h.date})</small></span>
        <strong>${h.delta}</strong>
      </div>
    `
      )
      .join("");
  }
}

function redeemReward(rewardId) {
  const rec = getCurrentUserRecord();
  const item = REWARDS_CATALOG.find((r) => r.id === rewardId);
  if (!rec || !item || rec.points < item.cost) return;

  rec.points -= item.cost;
  rec.history.unshift({
    date: getFormattedDate(),
    reason: `રિડીમ: ${item.titleGu}`,
    delta: `-${item.cost} ★`
  });
  saveState();
  renderHeaderAndSchedule();
  renderRewards();
  showToast(`🎉 ${item.titleGu} સફળતાપૂર્વક રિડીમ થયું!`);
}

async function generatePapersWithGemini() {
  const key = state.geminiKey.trim();
  const statusEl = document.getElementById("geminiStatusText");
  if (!key) {
    showToast("કૃપા કરીને પહેલા તમારી ફ્રી જેમિની API કી સેવ કરો.");
    return;
  }

  statusEl.textContent = "જેમિની દ્વારા ગુજરાતી પ્રશ્નો તૈયાર થઈ રહ્યા છે...";
  const dayKey = getDayKey();

  try {
    const prompt = `તમે ગુજરાત સરકારી પરીક્ષાઓના નિષ્ણાત છો. નીચેની પરીક્ષાઓ માટે ફક્ત શુદ્ધ ગુજરાતીમાં ૫-૫ બહુવિકલ્પ પ્રશ્નો (MCQ) JSON ફોર્મેટમાં આપો: ${EXAMS_DATA.map((e) => e.id).join(", ")}.
JSON સ્ટ્રક્ચર:
{ "constable": [{"q": "...", "options": ["...", "...", "...", "..."], "answer": 0, "explain": "..."}], ... }`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    if (!res.ok) {
      throw new Error(`API ભૂલ: ${res.status}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(rawText);

    let updatedCount = 0;
    EXAMS_DATA.forEach((exam) => {
      if (Array.isArray(parsed[exam.id]) && parsed[exam.id].length > 0) {
        state.customDailyPapers[`${dayKey}:${exam.id}`] = parsed[exam.id].slice(0, 5);
        updatedCount += 1;
      }
    });

    saveState();
    renderExamGrid();
    statusEl.textContent = `✅ ${updatedCount} પરીક્ષાઓના નવા ગુજરાતી પેપર સફળતાપૂર્વક અપડેટ થયા!`;
    showToast("નવા ગુજરાતી પેપર્સ અપડેટ થઈ ગયા!");
  } catch (err) {
    statusEl.textContent = `❌ અપડેટ નિષ્ફળ: ${err.message}`;
  }
}

function openLoginModal() {
  document.getElementById("loginModal").classList.remove("hidden");
}

function closeLoginModal() {
  document.getElementById("loginModal").classList.add("hidden");
}

function switchTab(tabName) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-tab") === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  });
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
  });

  document.getElementById("authActionBtn").addEventListener("click", () => {
    if (state.currentUser) {
      state.currentUser = null;
      saveState();
      renderHeaderAndSchedule();
      renderExamGrid();
      renderRewards();
      showToast("તમે લોગઆઉટ થઈ ગયા છો.");
    } else {
      openLoginModal();
    }
  });

  document.getElementById("closeLoginBtn").addEventListener("click", closeLoginModal);

  document.getElementById("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("loginNameInput").value.trim();
    const phone = document.getElementById("loginPhoneInput").value.trim();
    if (!name || phone.length !== 10) return;

    state.currentUser = { name, phone };
    getCurrentUserRecord();
    saveState();
    closeLoginModal();
    renderHeaderAndSchedule();
    renderExamGrid();
    renderRewards();
    showToast(`સ્વાગત છે, ${name}!`);
  });

  document.getElementById("prevQuestionBtn").addEventListener("click", () => {
    if (state.activeQuiz && state.activeQuiz.index > 0) {
      state.activeQuiz.index -= 1;
      renderActiveQuestion();
    }
  });

  document.getElementById("nextQuestionBtn").addEventListener("click", () => {
    if (state.activeQuiz && state.activeQuiz.index < state.activeQuiz.questions.length - 1) {
      state.activeQuiz.index += 1;
      renderActiveQuestion();
    }
  });

  document.getElementById("submitQuizBtn").addEventListener("click", submitActiveQuiz);

  document.getElementById("backToExamsBtn").addEventListener("click", () => {
    document.getElementById("resultBox").classList.add("hidden");
    document.getElementById("examGrid").classList.remove("hidden");
  });

  document.getElementById("viewWinnersAfterQuizBtn").addEventListener("click", () => {
    switchTab("winners");
  });

  document.getElementById("winnerExamFilter").addEventListener("change", renderWinners);
  document.getElementById("redeem100Btn").addEventListener("click", () => redeemReward("cash-100"));

  document.getElementById("demoPhaseBtn").addEventListener("click", () => {
    state.phase = (state.phase + 1) % 3;
    state.windowRemainingSec = state.phase === 2 ? 0 : 7200;
    saveState();
    renderHeaderAndSchedule();
    renderExamGrid();
    renderWinners();
    if (state.phase === 2) switchTab("winners");
  });

  document.getElementById("nextMorningBtn").addEventListener("click", () => {
    state.dayOffset += 1;
    state.phase = 0;
    state.windowRemainingSec = 7200;
    saveState();
    renderHeaderAndSchedule();
    renderExamGrid();
    renderWinners();
    switchTab("exams");
    showToast(`☀️ ${getFormattedDate()} ના સવારે ૭:૦૦ ના નવા પેપર અપડેટ થયા!`);
  });

  document.getElementById("saveGeminiKeyBtn").addEventListener("click", () => {
    state.geminiKey = document.getElementById("geminiKeyInput").value.trim();
    saveState();
    showToast("જેમિની API કી સેવ થઈ ગઈ.");
  });

  document.getElementById("generateDailyPapersBtn").addEventListener("click", generatePapersWithGemini);
}

function startWindowCountdown() {
  setInterval(() => {
    if (state.phase < 2 && state.windowRemainingSec > 0) {
      state.windowRemainingSec -= 1;
      if (state.windowRemainingSec === 0) {
        state.phase += 1;
        state.windowRemainingSec = state.phase === 1 ? 7200 : 0;
        renderExamGrid();
        renderWinners();
      }
      renderHeaderAndSchedule();
    }
  }, 1000);
}

loadState();
if (state.geminiKey) {
  document.getElementById("geminiKeyInput").value = state.geminiKey;
}
bindEvents();
renderHeaderAndSchedule();
renderExamGrid();
renderWinners();
renderRewards();
startWindowCountdown();
