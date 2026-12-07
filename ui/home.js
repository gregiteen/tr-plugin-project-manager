const counts = Object.freeze({ ready: 'Ready', running: 'Running', blocked: 'Blocked', complete: 'Complete' });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

class ProjectManagerHome extends HTMLElement {
  set host(value) {
    this.bridge = value;
    if (this.isConnected && this.bridge?.run) void this.refresh();
  }

  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{display:block;color:var(--color-text,#f1faf8);background:var(--color-background,#0f2226);font:15px/1.5 "IBM Plex Sans",system-ui,sans-serif}
      main{padding:clamp(16px,3vw,28px);margin:auto;max-width:960px}
      h1,h2,p{margin:0} h1{font-size:30px;line-height:1.15} h2{font-size:17px}
      header,.controls{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
      .controls{margin:18px 0} label{display:flex;align-items:center;gap:8px}
      button,select{min-height:44px;color:inherit;background:var(--color-surface,#142d31);border:1px solid var(--color-border,#416568);border-radius:4px;padding:0 12px;font:inherit}
      button:focus-visible,select:focus-visible{outline:2px solid var(--color-accent,#95d5cb);outline-offset:3px}
      .totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;margin:18px 0}
      .totals p{padding:12px;background:var(--color-surface,#142d31);border-top:2px solid var(--color-border,#416568)}
      strong{display:block;font-size:22px;color:var(--color-accent,#95d5cb)}
      .muted{color:var(--color-muted,#b3ccc7)}
      section{padding:14px 0;border-top:1px solid var(--color-border,#416568)}
      ul{margin:8px 0 0;padding:0;list-style:none} li{padding:8px 0;overflow-wrap:anywhere}
      code{font-size:12px;color:var(--color-accent,#95d5cb)}
      @media(max-width:440px){label{align-items:flex-start;flex-direction:column} select{max-width:100%}}
    </style><main>
      <header><h1>Project Manager</h1><button type="button">Refresh</button></header>
      <p class="execution muted"></p>
      <div class="totals" aria-label="Project counts"></div>
      <p class="jobs muted" aria-label="Job counts"></p>
      <div class="controls"><label>Repository <select><option value="">All repositories</option></select></label></div>
      <p class="muted" role="status">Loading project status…</p>
      <p role="alert"></p><div class="results"></div>
    </main>`;
    this.filter = root.querySelector('select');
    this.refreshButton = root.querySelector('button');
    this.feedback = root.querySelector('[role="status"]');
    this.alert = root.querySelector('[role="alert"]');
    this.controls = root.querySelector('.totals');
    this.execution = root.querySelector('.execution');
    this.jobs = root.querySelector('.jobs');
    this.results = root.querySelector('.results');
    this.refreshButton.addEventListener('click', () => void this.refresh());
    this.filter.addEventListener('change', () => this.renderResults());
    if (this.bridge?.run) void this.refresh();
  }

  async refresh() {
    if (!this.bridge?.run || this.refreshButton.disabled) return;
    this.refreshButton.disabled = true;
    this.alert.textContent = '';
    this.feedback.textContent = 'Reading project status…';
    try {
      const reply = await this.bridge.run('status', ['--json']);
      const output = reply?.output ?? reply;
      const result = typeof output === 'string' ? JSON.parse(output) : output;
      if (reply?.success === false || !result?.totals || !Array.isArray(result.repositories)) {
        throw new Error(result?.error || 'Project status is unavailable.');
      }
      this.report = result;
      const selected = this.filter.value;
      this.filter.replaceChildren(new Option('All repositories', ''),
        ...result.repositories.map(repo => new Option(repo.name, repo.path)));
      this.filter.value = result.repositories.some(repo => repo.path === selected) ? selected : '';
      this.feedback.textContent = `Updated ${new Date(result.generatedAt).toLocaleTimeString()}`;
      this.renderResults();
    } catch (error) {
      this.report = null;
      this.controls.replaceChildren();
      this.execution.textContent = '';
      this.jobs.textContent = '';
      this.results.replaceChildren();
      this.feedback.textContent = '';
      this.alert.textContent = error.message;
    } finally {
      this.refreshButton.disabled = false;
    }
  }

  renderResults() {
    if (!this.report) return;
    const statusCounts = this.report.statusCounts ?? Object.entries(counts)
      .map(([state, label]) => ({ label, count: this.report.totals[state] }));
    const totals = statusCounts.filter(({ count }) => count).map(({ label, count }) => {
      const tile = element('p', null, 'muted');
      tile.append(element('strong', String(count)), document.createTextNode(label));
      return tile;
    });
    this.controls.replaceChildren(...totals);
    this.execution.textContent = [
      this.report.campaign ? 'Automatic dispatch scheduled.' : 'Automatic dispatch paused.',
      this.report.execution?.reason,
    ].filter(Boolean).join(' ');
    const jobCounts = Object.entries(this.report.jobCounts ?? {}).filter(([, count]) => count);
    const ownershipCounts = Object.entries(this.report.failureOwnership ?? {}).filter(([, count]) => count);
    this.jobs.textContent = [
      jobCounts.map(([state, count]) => `${count} ${count === 1 ? 'job' : 'jobs'} ${state}`).join(' · '),
      ownershipCounts.length ? `Ownership: ${ownershipCounts.map(([owner, count]) => `${count} ${owner}`).join(', ')}` : '',
    ].filter(Boolean).join(' · ');
    const repos = this.report.repositories.filter(repo => this.filter.value ? repo.path === this.filter.value : repo.error || repo.projects.length);
    this.results.replaceChildren(...repos.map(repo => {
      const section = element('section');
      section.append(element('h2', repo.name));
      if (repo.error || !repo.projects.length) section.append(element('p', repo.error || 'No project documents found.', 'muted'));
      const list = element('ul');
      for (const project of repo.projects) {
        const row = element('li');
        const label = project.statusLabel ?? counts[project.state] ?? project.state;
        const ownerSuffix = project.failureOwner ? ` · Owner: ${project.failureOwner}` : '';
        row.append(element('b', project.name), document.createTextNode(` · ${label}${ownerSuffix}`));
        const job = project.job;
        const reason = project.statusReason || (project.reason !== job?.reason ? project.reason : null) || project.tasks?.next;
        if (reason) row.append(element('p', reason, 'muted'));
        if (job) {
          const phase = job.state === 'cancelled' ? 'canceled' : job.state;
          const detail = element('p', null, 'muted');
          detail.append(document.createTextNode(`Job ${phase} (last recorded)`));
          if (job.id) detail.append(document.createTextNode(' · '), element('code', job.id));
          const jobReason = job.reason?.replace(/; run total-recall plugin on meta-harness$/, '');
          if (jobReason && jobReason !== reason) detail.append(document.createTextNode(` · ${jobReason}`));
          row.append(detail);
        }
        list.append(row);
      }
      section.append(list);
      return section;
    }));
    if (!repos.length) this.results.append(element('p', 'No project documents found.'));
  }
}

if (!customElements.get('tr-project-manager-home')) customElements.define('tr-project-manager-home', ProjectManagerHome);
