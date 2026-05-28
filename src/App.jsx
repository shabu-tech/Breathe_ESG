import React, { useState } from "react";

const ingestionSources = [
  {
    title: "SAP systems",
    detail: "Collects fuel and company activity data from SAP systems.",
  },
  {
    title: "Electricity bills",
    detail: "Reads electricity bills, utility PDFs, and utility portal data.",
  },
  {
    title: "Travel platforms",
    detail: "Collects flight and business travel data from Concur or similar platforms.",
  },
];

const cleaningSteps = [
  "Fixes different data formats",
  "Converts units into standard values",
  "Organizes emissions into Scope 1, Scope 2, and Scope 3",
];

const analystActions = [
  "Review successful, failed, and suspicious records",
  "Approve or reject records",
  "Lock approved data for audits",
];

const auditHistory = ["Who uploaded it", "When it was edited", "Which source it came from"];

const reviewStats = [
  { label: "Rows normalized", value: "18.4k" },
  { label: "Needs review", value: "326" },
  { label: "Ready for audit", value: "96%" },
];

const uploadSections = [
  {
    id: "sap",
    title: "SAP systems",
    sourceHint: "SAP / Fuel",
    description: "Upload SAP fuel, procurement, plant, or activity exports.",
  },
  {
    id: "electricity",
    title: "Electricity bills",
    sourceHint: "Electricity / Utility",
    description: "Upload electricity bills, utility PDFs, meter records, or kWh files.",
  },
  {
    id: "travel",
    title: "Travel platforms",
    sourceHint: "Travel",
    description: "Upload Concur, Navan, flight, hotel, or business travel exports.",
  },
];

const baseClientLists = {
  approved: [
    { clientName: "GreenGrid Manufacturing", sourceType: "Electricity / Utility", scopeType: "Scope 2", carbonScore: 31 },
    { clientName: "EcoFleet Logistics", sourceType: "SAP / Fuel", scopeType: "Scope 1", carbonScore: 42 },
  ],
  rejected: [
    { clientName: "MetroAir Services", sourceType: "Travel", scopeType: "Scope 3", carbonScore: 86 },
  ],
  pending: [
    { clientName: "NorthStar Retail", sourceType: "SAP / Fuel", scopeType: "Scope 1", carbonScore: 58 },
    { clientName: "BluePeak Offices", sourceType: "Electricity / Utility", scopeType: "Scope 2", carbonScore: 49 },
  ],
};

const apiBase = window.location.port === "5173" ? "http://127.0.0.1:5174" : "";

async function postAuth(path, payload) {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }
  return data;
}

function App() {
  const [page, setPage] = useState("home");
  const [currentUser, setCurrentUser] = useState(null);

  const goHome = () => setPage("home");
  const goLogin = () => setPage("login");
  const goSignup = () => setPage("signup");
  const goProfile = () => setPage("profile");
  const handleAuth = (user) => {
    setCurrentUser(user);
    setPage("profile");
  };

  return (
    <div className="site-shell">
      <Header
        page={page}
        user={currentUser}
        goHome={goHome}
        goLogin={goLogin}
        goSignup={goSignup}
        goProfile={goProfile}
        logout={() => setCurrentUser(null)}
      />
      {page === "home" ? <HomePage user={currentUser} goSignup={goSignup} /> : null}
      {page === "login" ? <LoginPage onAuth={handleAuth} goSignup={goSignup} /> : null}
      {page === "signup" ? <SignupPage onAuth={handleAuth} goLogin={goLogin} /> : null}
      {page === "profile" ? (
        currentUser ? <ProfilePage user={currentUser} /> : <LoginPage onAuth={handleAuth} goSignup={goSignup} />
      ) : null}
      <Footer />
    </div>
  );
}

function Header({ page, user, goHome, goLogin, goSignup, goProfile, logout }) {
  return (
    <header className="site-header">
      <button className="brand-button" type="button" onClick={goHome} aria-label="Go to home">
        <span className="logo-frame">
          <img src="/co2-logo.png" alt="CO2 leaf logo" />
        </span>
        <span>
          <strong>Breathe ESG</strong>
          <small>Carbon data review</small>
        </span>
      </button>

      <nav className="header-nav" aria-label="Main navigation">
        <button className={page === "home" ? "is-active" : ""} type="button" onClick={goHome}>
          Home
        </button>
        {user ? (
          <>
            <button className={page === "profile" ? "is-active" : ""} type="button" onClick={goProfile}>
              Profile
            </button>
            <span className="user-chip">{user.name}</span>
            <button type="button" onClick={logout}>
              Log out
            </button>
          </>
        ) : (
          <>
            <button className={page === "login" ? "is-active" : ""} type="button" onClick={goLogin}>
              Log in
            </button>
            <button className="nav-cta" type="button" onClick={goSignup}>
              Sign up
            </button>
          </>
        )}
      </nav>
    </header>
  );
}

function ProfilePage({ user }) {
  const [selectedFiles, setSelectedFiles] = useState({});
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState({ type: "", text: "" });
  const [loadingSection, setLoadingSection] = useState("");

  async function readFileText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read the selected file."));
      reader.readAsText(file);
    });
  }

  async function analyzeDocument(event, section) {
    event.preventDefault();
    setStatus({ type: "", text: "" });

    const selectedFile = selectedFiles[section.id];
    if (!selectedFile) {
      setStatus({ type: "error", text: `Please upload a file for ${section.title}.` });
      return;
    }

    setLoadingSection(section.id);
    try {
      const fileText = await readFileText(selectedFile);
      const data = await postAuth("/api/emissions/analyze", {
        userId: user.id,
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        fileText,
        sourceHint: section.sourceHint,
      });
      const nextRecord = {
        ...data.record,
        clientName: user.name,
        uploadSection: section.title,
      };
      setResults((current) => [nextRecord, ...current]);
      setStatus({ type: "success", text: `${section.title}: ${data.message}` });
    } catch (error) {
      setStatus({ type: "error", text: error.message });
    } finally {
      setLoadingSection("");
    }
  }

  const latestResult = results[0];
  const clientLists = buildClientLists(results);

  return (
    <main className="profile-page">
      <section className="profile-card-panel">
        <div className="profile-avatar-letter">{user.name.charAt(0).toUpperCase()}</div>
        <div>
          <p className="eyebrow">User profile</p>
          <h1>{user.name}</h1>
          <dl className="profile-details">
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Number</dt>
              <dd>+91 {user.phone}</dd>
            </div>
            <div>
              <dt>Account created</dt>
              <dd>{user.createdAt}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="upload-workspace">
        <div className="section-heading">
          <p className="eyebrow">Document upload</p>
          <h2>Carbon emission score</h2>
          <p>
            Upload files in the correct section. Each section has its own score button and the result says whether the
            document is approved, rejected, or pending analyst review.
          </p>
        </div>

        <div className="upload-section-grid">
          {uploadSections.map((section) => (
            <form className="upload-panel" key={section.id} onSubmit={(event) => analyzeDocument(event, section)}>
              <div>
                <h3>{section.title}</h3>
                <p>{section.description}</p>
              </div>
              <label className="file-drop">
                <span>Upload file</span>
                <strong>{selectedFiles[section.id] ? selectedFiles[section.id].name : "No file selected"}</strong>
                <input
                  type="file"
                  accept=".txt,.csv,.json,.xml,.log,.pdf"
                  onChange={(event) =>
                    setSelectedFiles((current) => ({
                      ...current,
                      [section.id]: event.target.files?.[0] || null,
                    }))
                  }
                />
              </label>
              <button className="primary-action wide" type="submit" disabled={loadingSection === section.id}>
                {loadingSection === section.id ? "Checking..." : "Check score"}
              </button>
            </form>
          ))}
        </div>

        {status.text ? <p className={`form-message form-message--${status.type}`}>{status.text}</p> : null}

        {latestResult ? <EmissionResult result={latestResult} /> : null}
        <ScoreGuide result={latestResult} />
        <ClientDecisionBoard lists={clientLists} />
      </section>
    </main>
  );
}

function buildClientLists(results) {
  const lists = {
    approved: [...baseClientLists.approved],
    rejected: [...baseClientLists.rejected],
    pending: [...baseClientLists.pending],
  };

  results.forEach((record) => {
    const item = {
      clientName: record.clientName,
      sourceType: record.sourceType,
      scopeType: record.scopeType,
      carbonScore: record.carbonScore,
    };
    if (record.decision === "Approved") {
      lists.approved.unshift(item);
    } else if (record.decision === "Needs review") {
      lists.pending.unshift(item);
    } else {
      lists.rejected.unshift(item);
    }
  });

  return lists;
}

function EmissionResult({ result }) {
  const decisionClass = result.decision === "Approved" ? "approved" : result.decision === "Needs review" ? "review" : "rejected";

  return (
    <section className="result-card">
      <div className="score-ring">
        <strong>{Math.round(result.carbonScore)}</strong>
        <span>score</span>
      </div>
      <div className="result-main">
        <div className="result-heading">
          <div>
            <p className="eyebrow">Analysis result</p>
            <h2>{result.fileName}</h2>
          </div>
          <span className={`decision-badge decision-badge--${decisionClass}`}>{result.decision}</span>
        </div>
        <p>{result.reason}</p>
        <dl className="result-details">
          <div>
            <dt>Detected source</dt>
            <dd>{result.sourceType}</dd>
          </div>
          <div>
            <dt>Emission scope</dt>
            <dd>{result.scopeType}</dd>
          </div>
          <div>
            <dt>Uploaded by</dt>
            <dd>{result.uploadedBy}</dd>
          </div>
          <div>
            <dt>Audit time</dt>
            <dd>{result.uploadedAt}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function ScoreGuide({ result }) {
  const recommendation =
    result?.decision === "Approved"
      ? "Recommendation: Keep the file in the approved audit set and continue monitoring monthly emissions."
      : result?.decision === "Needs review"
        ? "Recommendation: Ask an analyst to verify units, dates, source system, and unusual values before approval."
        : result
          ? "Recommendation: Reject this upload for now, correct the source document, and upload a cleaner file."
          : "Recommendation: Upload a file from SAP, electricity bills, or travel platforms to calculate the score.";

  return (
    <section className="score-guide">
      <article>
        <p className="eyebrow">Maximum good score</p>
        <h3>44 or below is good</h3>
        <p>Scores from 0 to 44 are approved. Scores from 45 to 74 are pending. Scores from 75 to 100 are rejected.</p>
      </article>
      <article>
        <p className="eyebrow">Carbon recommendation</p>
        <h3>{result ? `${result.decision} recommendation` : "Waiting for document"}</h3>
        <p>{recommendation}</p>
      </article>
    </section>
  );
}

function ClientDecisionBoard({ lists }) {
  return (
    <section className="client-board">
      <ClientList title="Approved clients" tone="approved" items={lists.approved} />
      <ClientList title="Rejection list" tone="rejected" items={lists.rejected} />
      <ClientList title="Pending list" tone="review" items={lists.pending} />
    </section>
  );
}

function ClientList({ title, tone, items }) {
  return (
    <article className="client-list">
      <div className="client-list-header">
        <h3>{title}</h3>
        <span className={`decision-badge decision-badge--${tone}`}>{items.length}</span>
      </div>
      <div className="client-list-rows">
        {items.map((item, index) => (
          <div className="client-row" key={`${title}-${item.clientName}-${index}`}>
            <strong>{item.clientName}</strong>
            <span>{item.sourceType}</span>
            <small>
              {item.scopeType} | Score {Math.round(item.carbonScore)}
            </small>
          </div>
        ))}
      </div>
    </article>
  );
}

function HomePage({ user, goSignup }) {
  return (
    <main>
      <section className="hero-section">
        <div className="hero-copy">
          <p className="eyebrow">Enterprise emissions intelligence</p>
          <h1>Breathe ESG</h1>
          <p className="hero-lede">
            It is an ESG emissions data management and audit platform for companies. It combines SAP, utility bill,
            and travel data into one system so total carbon emissions can be calculated easily.
          </p>
          <p className="signin-score-line">Sign in to calculate the carbon emission score.</p>
          {user ? (
            <p className="welcome-message">Welcome, {user.name}. Your account is connected to {user.email}.</p>
          ) : null}
          <div className="hero-actions">
            <button className="primary-action" type="button" onClick={goSignup}>
              Create account
            </button>
            <a className="secondary-action" href="#usage">
              See usage
            </a>
          </div>
        </div>

        <div className="hero-panel" aria-label="Carbon review dashboard preview">
          <div className="panel-topline">
            <span>Analyst queue</span>
            <strong>May Review</strong>
          </div>
          <div className="metric-grid">
            {reviewStats.map((stat) => (
              <div key={stat.label} className="metric-tile">
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
          <div className="review-list">
            <ReviewRow source="SAP Fuel" status="Unit mismatch" tone="warning" />
            <ReviewRow source="Utility PDF" status="Ready to approve" tone="good" />
            <ReviewRow source="Travel API" status="Missing distance" tone="review" />
          </div>
        </div>
      </section>

      <section className="content-band" id="usage">
        <div className="section-heading">
          <p className="eyebrow">Website usage</p>
          <h2>What this website is used for</h2>
        </div>
        <div className="usage-grid">
          <article>
            <span className="icon-chip">01</span>
            <h3>Collects data</h3>
            <p>
              Collects company emissions data from SAP systems, electricity bills, utility portals, and travel platforms.
            </p>
          </article>
          <article>
            <span className="icon-chip">02</span>
            <h3>Cleans and standardizes</h3>
            <p>
              Fixes different formats, converts units, and organizes emissions into Scope 1, Scope 2, and Scope 3.
            </p>
          </article>
          <article>
            <span className="icon-chip">03</span>
            <h3>Supports audit review</h3>
            <p>
              Shows successful records, failed records, suspicious values, approvals, rejections, and locked audit data.
            </p>
          </article>
        </div>
      </section>

      <section className="split-section">
        <div>
          <p className="eyebrow">How it works</p>
          <h2>One system for company carbon data</h2>
          <p>
            A company may have fuel data in SAP, electricity data in PDFs, and flight data in Concur. This app combines
            all of them into one ESG system so the company can calculate total carbon emissions easily.
          </p>
        </div>
        <div className="source-stack">
          {ingestionSources.map((source) => (
            <article key={source.title}>
              <h3>{source.title}</h3>
              <p>{source.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <p className="eyebrow">Dashboard and audit</p>
          <h2>What analysts can do</h2>
        </div>
        <div className="detail-grid">
          <InfoList title="Data cleaning" items={cleaningSteps} />
          <InfoList title="Analyst review" items={analystActions} />
          <InfoList title="Audit history" items={auditHistory} />
        </div>
      </section>

      <section className="contact-section" id="contact">
        <div>
          <p className="eyebrow">Contact details</p>
          <h2>Talk to Breathe ESG</h2>
          <p>For onboarding, analyst review, and audit workflow support.</p>
        </div>
        <address>
          <a href="mailto:support@breatheesg.com">support@breatheesg.com</a>
          <a href="tel:+919876543210">+91 98765 43210</a>
          <span>Bengaluru, India</span>
        </address>
      </section>
    </main>
  );
}

function InfoList({ title, items }) {
  return (
    <article className="info-list">
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </article>
  );
}

function ReviewRow({ source, status, tone }) {
  return (
    <div className="review-row">
      <span>{source}</span>
      <strong className={`status-pill status-pill--${tone}`}>{status}</strong>
    </div>
  );
}

function LoginPage({ onAuth, goSignup }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [status, setStatus] = useState({ type: "", text: "" });
  const [loading, setLoading] = useState(false);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setStatus({ type: "", text: "" });
    try {
      const data = await postAuth("/api/login", form);
      setStatus({ type: "success", text: data.message });
      onAuth(data.user);
    } catch (error) {
      setStatus({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <AuthAside title="Welcome back" copy="Log in to continue checking data quality and approving emissions records." />
      <section className="auth-card">
        <p className="eyebrow">Secure access</p>
        <h1>Log in</h1>
        <form onSubmit={submit}>
          <label>
            Email
            <input
              type="email"
              placeholder="name@company.com"
              autoComplete="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              placeholder="Enter password"
              autoComplete="current-password"
              value={form.password}
              onChange={(event) => update("password", event.target.value)}
              required
            />
          </label>
          {status.text ? <p className={`form-message form-message--${status.type}`}>{status.text}</p> : null}
          <button className="primary-action wide" type="submit" disabled={loading}>
            {loading ? "Logging in..." : "Log in"}
          </button>
        </form>
        <p className="auth-switch">
          New to Breathe ESG?
          <button type="button" onClick={goSignup}>
            Sign up
          </button>
        </p>
      </section>
    </main>
  );
}

function SignupPage({ onAuth, goLogin }) {
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [status, setStatus] = useState({ type: "", text: "" });
  const [loading, setLoading] = useState(false);

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setStatus({ type: "", text: "" });
    try {
      const data = await postAuth("/api/signup", form);
      setStatus({ type: "success", text: data.message });
      onAuth(data.user);
    } catch (error) {
      setStatus({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <AuthAside title="Create your workspace" copy="Start with clean user details before connecting ESG data sources." />
      <section className="auth-card">
        <p className="eyebrow">New account</p>
        <h1>Sign up</h1>
        <form onSubmit={submit}>
          <label>
            Name
            <input
              type="text"
              placeholder="Enter full name"
              autoComplete="name"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              required
            />
          </label>
          <label>
            Number
            <div className="phone-field">
              <span>+91</span>
              <input
                type="tel"
                placeholder="98765 43210"
                autoComplete="tel"
                value={form.phone}
                onChange={(event) => update("phone", event.target.value)}
                required
              />
            </div>
          </label>
          <label>
            Email
            <input
              type="email"
              placeholder="name@company.com"
              autoComplete="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              placeholder="Create password"
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => update("password", event.target.value)}
              minLength={8}
              required
            />
          </label>
          <p className="password-rules">Password must be 8+ characters with 1 uppercase letter and 1 symbol.</p>
          {status.text ? <p className={`form-message form-message--${status.type}`}>{status.text}</p> : null}
          <button className="primary-action wide" type="submit" disabled={loading}>
            {loading ? "Creating..." : "Create account"}
          </button>
        </form>
        <p className="auth-switch">
          Already have an account?
          <button type="button" onClick={goLogin}>
            Log in
          </button>
        </p>
      </section>
    </main>
  );
}

function AuthAside({ title, copy }) {
  return (
    <section className="auth-aside">
      <img src="/co2-logo.png" alt="" />
      <h2>{title}</h2>
      <p>{copy}</p>
      <div className="mini-checklist">
        <span>Source mapping</span>
        <span>Analyst review</span>
        <span>Audit lock</span>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <strong>Breathe ESG</strong>
        <span>Carbon data ingestion, review, and audit readiness.</span>
      </div>
      <div className="footer-links">
        <a href="mailto:support@breatheesg.com">support@breatheesg.com</a>
        <a href="tel:+919876543210">+91 98765 43210</a>
      </div>
    </footer>
  );
}

export default App;
