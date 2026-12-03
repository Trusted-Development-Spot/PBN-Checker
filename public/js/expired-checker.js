/**
 * PBN Skye — Expired Domain Cleanliness, RDAP Age & Wayback History Checker
 * 100% Client-Side: Uses IANA/Verisign/PIR RDAP, Archive.org Wayback API, DoH DNS, and Public CORS Scan
 */

(function () {
  'use strict';

  const SAMPLE_EXPIRED_DOMAINS = [
    'wordpress.org',
    'moz.com',
    'backlinko.com',
    'searchengineland.com',
    'example-available-domain-check99.com'
  ];

  const MAX_BATCH = 10;

  // Known CORS-friendly authoritative RDAP bases for instant lookup
  const KNOWN_RDAP_SERVERS = {
    com: 'https://rdap.verisign.com/com/v1/',
    net: 'https://rdap.verisign.com/net/v1/',
    org: 'https://rdap.publicinterestregistry.org/rdap/',
    info: 'https://rdap.identitydigital.services/rdap/',
    io: 'https://rdap.identitydigital.services/rdap/',
    co: 'https://rdap.registry.co/rdap/',
    biz: 'https://rdap.nic.biz/',
    xyz: 'https://rdap.centralnic.com/xyz/',
    site: 'https://rdap.centralnic.com/site/',
    online: 'https://rdap.centralnic.com/online/',
    tech: 'https://rdap.centralnic.com/tech/'
  };

  const PARKED_SIGNATURES = [
    'domain for sale',
    'buy this domain',
    'is for sale',
    'hugedomains.com',
    'sedoparking',
    'sedo.com',
    'afternic',
    'parkingcrew',
    'bodis.com',
    'dan.com',
    'this domain is parked',
    'domain parking'
  ];

  const SPAM_KEYWORDS = [
    'slot gacor',
    'judi online',
    'togel',
    'casino online',
    'online gambling',
    'buy viagra',
    'cheap cialis',
    'porn',
    'escort service'
  ];

  // DOM Elements
  let domainsInput;
  let inputErrorEl;
  let runCheckBtn;
  let loadSampleBtn;
  let clearBtn;
  let exportCsvBtn;
  let progressContainer;
  let progressBar;
  let progressText;
  let currentDomainStatus;
  let emptyState;
  let summarySection;
  let resultsContainer;
  let resultsTableBody;
  let statTotalEl;
  let statCleanEl;
  let statRiskyEl;
  let statAvgAgeEl;

  let checkedDomains = [];
  let isChecking = false;
  let ianaRdapCache = null;

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showInputError(msg) {
    if (!inputErrorEl) return;
    if (msg) {
      inputErrorEl.textContent = msg;
      inputErrorEl.classList.remove('hidden');
    } else {
      inputErrorEl.textContent = '';
      inputErrorEl.classList.add('hidden');
    }
  }

  function initElements() {
    domainsInput = document.getElementById('expired-domains-input');
    inputErrorEl = document.getElementById('expired-input-error');
    runCheckBtn = document.getElementById('run-expired-check-btn');
    loadSampleBtn = document.getElementById('load-expired-sample-btn');
    clearBtn = document.getElementById('clear-expired-btn');
    exportCsvBtn = document.getElementById('export-expired-csv-btn');
    progressContainer = document.getElementById('expired-progress-container');
    progressBar = document.getElementById('expired-progress-bar');
    progressText = document.getElementById('expired-progress-text');
    currentDomainStatus = document.getElementById('expired-domain-status');
    emptyState = document.getElementById('expired-empty-state');
    summarySection = document.getElementById('expired-summary-section');
    resultsContainer = document.getElementById('expired-results-container');
    resultsTableBody = document.getElementById('expired-results-body');
    statTotalEl = document.getElementById('exp-stat-total');
    statCleanEl = document.getElementById('exp-stat-clean');
    statRiskyEl = document.getElementById('exp-stat-risky');
    statAvgAgeEl = document.getElementById('exp-stat-avg-age');
  }

  function cleanDomainName(raw) {
    if (!raw) return '';
    let domain = raw.trim().toLowerCase();
    domain = domain.replace(/^https?:\/\//i, '');
    domain = domain.replace(/^www\./i, '');
    domain = domain.split('/')[0].split('?')[0].split('#')[0];
    return domain.trim();
  }

  function isValidDomain(domain) {
    if (!domain || domain.length < 3 || domain.length > 253) return false;
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(domain);
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  // 1. Resolve Authoritative RDAP Server via IANA Bootstrap
  async function getRdapBaseForTld(tld) {
    if (KNOWN_RDAP_SERVERS[tld]) return KNOWN_RDAP_SERVERS[tld];

    if (!ianaRdapCache) {
      try {
        const res = await fetchWithTimeout('https://data.iana.org/rdap/dns.json', {}, 5000);
        if (res.ok) {
          ianaRdapCache = await res.json();
        }
      } catch (e) {
        ianaRdapCache = { services: [] };
      }
    }

    if (ianaRdapCache && Array.isArray(ianaRdapCache.services)) {
      for (const [tlds, urls] of ianaRdapCache.services) {
        if (Array.isArray(tlds) && tlds.includes(tld) && Array.isArray(urls) && urls.length > 0) {
          const base = urls.find((u) => u.startsWith('https://')) || urls[0];
          return base.endsWith('/') ? base : `${base}/`;
        }
      }
    }
    return null;
  }

  function extractRegistrarFromRdap(data) {
    if (!data || !Array.isArray(data.entities)) return 'Unknown';
    for (const ent of data.entities) {
      if (Array.isArray(ent.roles) && ent.roles.includes('registrar')) {
        if (Array.isArray(ent.vcardArray) && Array.isArray(ent.vcardArray[1])) {
          const fnEntry = ent.vcardArray[1].find((item) => Array.isArray(item) && item[0] === 'fn');
          if (fnEntry && fnEntry[3]) return String(fnEntry[3]).trim();
        }
        if (ent.handle) return `Registrar #${ent.handle}`;
      }
    }
    return 'Unknown';
  }

  function formatAge(createdIso) {
    if (!createdIso) return { ageYears: null, label: 'Unknown' };
    const created = new Date(createdIso);
    if (isNaN(created.getTime())) return { ageYears: null, label: 'Unknown' };
    const diffMs = Date.now() - created.getTime();
    const years = diffMs / (1000 * 60 * 60 * 24 * 365.25);
    const rounded = Math.max(0, Math.round(years * 10) / 10);
    return {
      ageYears: rounded,
      label: rounded >= 1 ? `${rounded.toFixed(1)} yrs (${created.getUTCFullYear()})` : `<1 yr (${created.getUTCFullYear()})`
    };
  }

  async function lookupRdap(domain) {
    const out = {
      registered: null,
      createdDate: null,
      expiryDate: null,
      ageYears: null,
      ageLabel: 'Unknown',
      registrar: 'Unknown',
      statuses: []
    };

    const parts = domain.split('.');
    const tld = parts[parts.length - 1].toLowerCase();
    const base = await getRdapBaseForTld(tld);
    if (!base) return out;

    const rdapUrl = `${base}domain/${encodeURIComponent(domain)}`;
    let data = null;

    try {
      const res = await fetchWithTimeout(rdapUrl, { headers: { Accept: 'application/rdap+json, application/json' } }, 6500);
      if (res.status === 404) {
        out.registered = false;
        out.ageLabel = 'Available / Dropped';
        out.registrar = 'None (Unregistered)';
        out.statuses = ['available'];
        return out;
      }
      if (res.ok) {
        data = await res.json();
      }
    } catch (err) {
      // Fallback via public CORS proxy for ccTLD RDAP registries without CORS headers
      try {
        const proxyRes = await fetchWithTimeout(
          `https://api.allorigins.win/get?url=${encodeURIComponent(rdapUrl)}`,
          {},
          6500
        );
        if (proxyRes.ok) {
          const wrapped = await proxyRes.json();
          if (wrapped && wrapped.status && wrapped.status.http_code === 404) {
            out.registered = false;
            out.ageLabel = 'Available / Dropped';
            out.registrar = 'None (Unregistered)';
            out.statuses = ['available'];
            return out;
          }
          if (wrapped && wrapped.contents) {
            data = JSON.parse(wrapped.contents);
          }
        }
      } catch (e2) {
        // Unable to fetch RDAP
      }
    }

    if (!data) return out;

    out.registered = true;
    out.registrar = extractRegistrarFromRdap(data);
    out.statuses = Array.isArray(data.status) ? data.status : [];

    if (Array.isArray(data.events)) {
      const regEv = data.events.find((e) => e.eventAction === 'registration');
      const expEv = data.events.find((e) => e.eventAction === 'expiration');
      if (regEv && regEv.eventDate) {
        out.createdDate = regEv.eventDate.slice(0, 10);
        const ageInfo = formatAge(regEv.eventDate);
        out.ageYears = ageInfo.ageYears;
        out.ageLabel = ageInfo.label;
      }
      if (expEv && expEv.eventDate) {
        out.expiryDate = expEv.eventDate.slice(0, 10);
      }
    }

    return out;
  }

  // 2. Archive.org Wayback Machine Lookup
  async function lookupWayback(domain) {
    const out = {
      available: false,
      closestUrl: `https://web.archive.org/web/*/${domain}`,
      closestDate: null,
      earliestYear: null,
      latestYear: null,
      captureYearsCount: 0
    };

    try {
      const res = await fetchWithTimeout(
        `https://archive.org/wayback/available?url=${encodeURIComponent(domain)}`,
        {},
        6500
      );
      if (res.ok) {
        const data = await res.json();
        const closest = data?.archived_snapshots?.closest;
        if (closest && closest.available) {
          out.available = true;
          out.closestUrl = closest.url || out.closestUrl;
          if (closest.timestamp && closest.timestamp.length >= 8) {
            const ts = closest.timestamp;
            out.closestDate = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
            out.latestYear = parseInt(ts.slice(0, 4), 10);
          }
        }
      }
    } catch (e) {
      // ignore availability error
    }

    // Fetch CDX yearly snapshots via CORS proxy to get earliest year
    try {
      const cdxTarget = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&limit=25&filter=statuscode:200&collapse=timestamp:4`;
      const cdxRes = await fetchWithTimeout(
        `https://api.allorigins.win/get?url=${encodeURIComponent(cdxTarget)}`,
        {},
        6500
      );
      if (cdxRes.ok) {
        const wrapped = await cdxRes.json();
        if (wrapped && wrapped.contents) {
          const rows = JSON.parse(wrapped.contents);
          if (Array.isArray(rows) && rows.length > 1) {
            const years = rows
              .slice(1)
              .map((r) => parseInt(String(r[1] || '').slice(0, 4), 10))
              .filter((y) => !isNaN(y) && y >= 1995);
            if (years.length > 0) {
              out.available = true;
              out.earliestYear = Math.min(...years);
              out.latestYear = Math.max(...years);
              out.captureYearsCount = new Set(years).size;
            }
          }
        }
      }
    } catch (e) {
      // Optional enrichment; fallback cleanly to availability result
    }

    return out;
  }

  // 3. DNS & Email Hygiene Check (Google DoH + Cloudflare DoH fallback)
  async function resolveDns(name, type) {
    try {
      const res = await fetchWithTimeout(
        `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
        { headers: { Accept: 'application/json' } },
        5000
      );
      if (res.ok) {
        const data = await res.json();
        return Array.isArray(data.Answer) ? data.Answer : [];
      }
    } catch (e) {
      try {
        const cfRes = await fetchWithTimeout(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
          { headers: { Accept: 'application/dns-json' } },
          5000
        );
        if (cfRes.ok) {
          const cfData = await cfRes.json();
          return Array.isArray(cfData.Answer) ? cfData.Answer : [];
        }
      } catch (e2) {
        return [];
      }
    }
    return [];
  }

  async function lookupDnsSignals(domain) {
    const [aAns, mxAns, txtAns, dmarcAns] = await Promise.all([
      resolveDns(domain, 'A'),
      resolveDns(domain, 'MX'),
      resolveDns(domain, 'TXT'),
      resolveDns(`_dmarc.${domain}`, 'TXT')
    ]);

    const ips = aAns.filter((a) => a.type === 1).map((a) => a.data);
    const mx = mxAns.filter((a) => a.type === 15).map((a) => a.data);
    const hasSpf = txtAns.some((a) => a.type === 16 && /v=spf1/i.test(a.data));
    const hasDmarc = dmarcAns.some((a) => a.type === 16 && /v=DMARC1/i.test(a.data));

    return {
      hasActiveIp: ips.length > 0,
      ip: ips[0] || 'NXDOMAIN',
      hasMx: mx.length > 0,
      hasSpf,
      hasDmarc
    };
  }

  // 4. Live Page Parked / Spam Risk Scan
  async function scanLivePageSignals(domain, hasActiveIp) {
    const out = {
      title: '',
      isParked: false,
      spamHits: []
    };
    if (!hasActiveIp) return out;

    try {
      const res = await fetchWithTimeout(
        `https://api.allorigins.win/get?url=${encodeURIComponent('https://' + domain)}`,
        {},
        6000
      );
      if (res.ok) {
        const data = await res.json();
        const html = (data && typeof data.contents === 'string') ? data.contents : '';
        if (html) {
          const lower = html.toLowerCase();
          const titleMatch = html.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
          if (titleMatch && titleMatch[1]) {
            out.title = titleMatch[1].replace(/\s+/g, ' ').trim();
          }

          out.isParked = PARKED_SIGNATURES.some((sig) => lower.includes(sig));
          out.spamHits = SPAM_KEYWORDS.filter((kw) => lower.includes(kw));
        }
      }
    } catch (e) {
      // Ignore unreachable sites gracefully
    }
    return out;
  }

  // 5. Scoring & Risk Assessment
  function computeDomainEvaluation(item) {
    let score = 70;
    const notes = [];

    // RDAP Age & Status
    if (item.rdap.registered === false) {
      score += 5;
      notes.push({ level: 'info', text: 'Domain appears unregistered / available to hand-register.' });
    } else if (item.rdap.ageYears !== null) {
      if (item.rdap.ageYears >= 10) {
        score += 18;
        notes.push({ level: 'good', text: `High domain longevity (${item.rdap.ageYears.toFixed(1)} years old).` });
      } else if (item.rdap.ageYears >= 3) {
        score += 10;
        notes.push({ level: 'good', text: `Established registration age (${item.rdap.ageYears.toFixed(1)} years).` });
      } else {
        score -= 8;
        notes.push({ level: 'warn', text: `Young registration (${item.rdap.ageYears.toFixed(1)} years); verify previous drop resets.` });
      }
    } else {
      notes.push({ level: 'warn', text: 'RDAP creation date unavailable for this TLD; verify WHOIS manually.' });
    }

    const badStatuses = item.rdap.statuses.filter((s) =>
      /pendingdelete|redemptionperiod|clienthold|serverhold/i.test(s)
    );
    if (badStatuses.length > 0) {
      score -= 15;
      notes.push({ level: 'warn', text: `Lifecycle status alert: ${badStatuses.join(', ')}.` });
    }

    // Wayback Signals
    if (item.wayback.available) {
      score += 12;
      if (item.wayback.earliestYear) {
        notes.push({
          level: 'good',
          text: `Wayback archive verified (${item.wayback.earliestYear}–${item.wayback.latestYear || item.wayback.earliestYear}).`
        });
      } else {
        notes.push({ level: 'good', text: `Wayback snapshot found (closest: ${item.wayback.closestDate || 'available'}).` });
      }
    } else {
      score -= 22;
      notes.push({ level: 'warn', text: 'No Wayback Machine snapshots found — check backlink origin carefully.' });
    }

    // DNS & Email Signals
    if (item.dns.hasMx && (item.dns.hasSpf || item.dns.hasDmarc)) {
      score += 5;
      notes.push({ level: 'good', text: 'Active mail hygiene (MX + SPF/DMARC) indicates genuine past/active use.' });
    }

    // Parked & Spam Risks
    if (item.live.isParked) {
      score -= 20;
      notes.push({ level: 'risk', text: 'Domain currently resolves to a domain-parking / for-sale landing page.' });
    }

    if (item.live.spamHits.length > 0) {
      score -= 45;
      notes.push({ level: 'risk', text: `High-risk spam keywords detected on live HTML (${item.live.spamHits.slice(0, 3).join(', ')}).` });
    }

    score = Math.max(0, Math.min(100, Math.round(score)));

    let verdict = 'Clean History';
    let badgeClass =
      'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50';

    if (item.live.spamHits.length > 0 || score < 50) {
      verdict = 'High Risk';
      badgeClass =
        'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50';
    } else if (item.live.isParked || !item.wayback.available || badStatuses.length > 0 || score < 75) {
      verdict = 'Caution / Review';
      badgeClass =
        'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
    }

    return { score, verdict, badgeClass, notes };
  }

  async function inspectDomain(domain) {
    const dns = await lookupDnsSignals(domain);
    const [rdap, wayback, live] = await Promise.all([
      lookupRdap(domain),
      lookupWayback(domain),
      scanLivePageSignals(domain, dns.hasActiveIp)
    ]);

    const item = { domain, rdap, wayback, dns, live };
    item.eval = computeDomainEvaluation(item);
    return item;
  }

  function renderResults(items) {
    emptyState.classList.add('hidden');
    summarySection.classList.remove('hidden');
    resultsContainer.classList.remove('hidden');

    const total = items.length;
    const cleanCount = items.filter((d) => d.eval.verdict === 'Clean History').length;
    const riskyCount = items.filter((d) => d.eval.verdict !== 'Clean History').length;
    const ages = items.map((d) => d.rdap.ageYears).filter((a) => typeof a === 'number');
    const avgAge = ages.length > 0 ? `${(ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1)} yrs` : 'N/A';

    statTotalEl.textContent = String(total);
    statCleanEl.textContent = String(cleanCount);
    statRiskyEl.textContent = String(riskyCount);
    statAvgAgeEl.textContent = avgAge;

    resultsTableBody.innerHTML = '';
    items.forEach((item, idx) => {
      const tr = document.createElement('tr');
      tr.className =
        'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-b border-slate-200/80 dark:border-slate-800 text-sm';

      const wbTimelineUrl = `https://web.archive.org/web/*/${encodeURIComponent(item.domain)}`;
      const googleIndexUrl = `https://www.google.com/search?q=${encodeURIComponent('site:' + item.domain)}`;

      const notesHtml = item.eval.notes
        .map((n) => {
          const color =
            n.level === 'risk'
              ? 'text-rose-600 dark:text-rose-400'
              : n.level === 'warn'
              ? 'text-amber-600 dark:text-amber-400'
              : n.level === 'good'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400';
          return `<div class="text-[11px] ${color} mt-0.5">• ${escapeHtml(n.text)}</div>`;
        })
        .join('');

      const waybackText = item.wayback.available
        ? item.wayback.earliestYear
          ? `${item.wayback.earliestYear} – ${item.wayback.latestYear || item.wayback.earliestYear}`
          : `Archived (${item.wayback.closestDate || 'Yes'})`
        : 'No Snapshots';

      const statusList =
        item.rdap.statuses.length > 0
          ? item.rdap.statuses.slice(0, 2).map(escapeHtml).join(', ')
          : 'Unknown';

      const dnsBadges = [
        item.dns.hasActiveIp
          ? `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-300">IP: ${escapeHtml(item.dns.ip)}</span>`
          : `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500">NXDOMAIN</span>`,
        item.dns.hasMx
          ? `<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-[10px] font-mono text-emerald-700 dark:text-emerald-400">MX</span>`
          : '',
        item.dns.hasSpf
          ? `<span class="inline-block px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-[10px] font-mono text-indigo-700 dark:text-indigo-400">SPF</span>`
          : '',
        item.dns.hasDmarc
          ? `<span class="inline-block px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-[10px] font-mono text-indigo-700 dark:text-indigo-400">DMARC</span>`
          : ''
      ]
        .filter(Boolean)
        .join(' ');

      const scoreColor =
        item.eval.score >= 75
          ? 'text-emerald-600 dark:text-emerald-400'
          : item.eval.score >= 50
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-rose-600 dark:text-rose-400';

      tr.innerHTML = `
        <td class="py-3.5 px-4 align-top">
          <div class="flex items-center gap-2">
            <span class="text-slate-400 font-mono text-xs">${idx + 1}.</span>
            <span class="font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(item.domain)}</span>
            <span class="font-mono text-xs font-bold ${scoreColor}">${item.eval.score}/100</span>
          </div>
          ${item.live.title ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-xs">Title: ${escapeHtml(item.live.title)}</div>` : ''}
          <div class="mt-1.5 flex items-center gap-2">
            <a href="${wbTimelineUrl}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">Wayback ↗</a>
            <span class="text-slate-300 dark:text-slate-700">|</span>
            <a href="${googleIndexUrl}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:underline">site: Index ↗</a>
          </div>
          <div class="mt-1.5">${notesHtml}</div>
        </td>
        <td class="py-3.5 px-4 align-top text-xs">
          <div class="font-semibold text-slate-800 dark:text-slate-200 font-mono">${escapeHtml(item.rdap.ageLabel)}</div>
          ${item.rdap.expiryDate ? `<div class="text-[11px] text-slate-400 font-mono mt-0.5">Exp: ${escapeHtml(item.rdap.expiryDate)}</div>` : ''}
        </td>
        <td class="py-3.5 px-4 align-top text-xs text-slate-700 dark:text-slate-300">
          <div class="font-medium">${escapeHtml(item.rdap.registrar)}</div>
          <div class="text-[11px] text-slate-400 font-mono mt-0.5">${statusList}</div>
        </td>
        <td class="py-3.5 px-4 align-top text-xs">
          <div class="font-medium ${item.wayback.available ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}">${escapeHtml(waybackText)}</div>
          ${item.wayback.closestDate ? `<div class="text-[11px] text-slate-400 font-mono mt-0.5">Latest: ${escapeHtml(item.wayback.closestDate)}</div>` : ''}
        </td>
        <td class="py-3.5 px-4 align-top">
          <div class="flex flex-wrap gap-1">${dnsBadges}</div>
        </td>
        <td class="py-3.5 px-4 align-top text-right whitespace-nowrap">
          <span class="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold ${item.eval.badgeClass}">
            ${escapeHtml(item.eval.verdict)}
          </span>
        </td>
      `;

      resultsTableBody.appendChild(tr);
    });
  }

  function exportCsv() {
    if (!checkedDomains || checkedDomains.length === 0) return;
    const headers = [
      'Domain',
      'Cleanliness Score',
      'Verdict',
      'Registered',
      'Age',
      'Created Date',
      'Expiry Date',
      'Registrar',
      'Wayback Available',
      'Wayback Earliest Year',
      'Wayback Latest Date',
      'Active IP',
      'Has MX',
      'Has SPF',
      'Has DMARC',
      'Parked Page',
      'Findings'
    ];

    const rows = checkedDomains.map((d) => [
      `"${d.domain}"`,
      d.eval.score,
      `"${d.eval.verdict}"`,
      `"${d.rdap.registered === null ? 'Unknown' : d.rdap.registered ? 'Yes' : 'Available'}"`,
      `"${d.rdap.ageLabel.replace(/"/g, '""')}"`,
      `"${d.rdap.createdDate || ''}"`,
      `"${d.rdap.expiryDate || ''}"`,
      `"${d.rdap.registrar.replace(/"/g, '""')}"`,
      `"${d.wayback.available ? 'Yes' : 'No'}"`,
      `"${d.wayback.earliestYear || ''}"`,
      `"${d.wayback.closestDate || ''}"`,
      `"${d.dns.ip}"`,
      `"${d.dns.hasMx ? 'Yes' : 'No'}"`,
      `"${d.dns.hasSpf ? 'Yes' : 'No'}"`,
      `"${d.dns.hasDmarc ? 'Yes' : 'No'}"`,
      `"${d.live.isParked ? 'Yes' : 'No'}"`,
      `"${d.eval.notes.map((n) => n.text).join(' | ').replace(/"/g, '""')}"`
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `pbn-skye-expired-domain-audit-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function runCheck() {
    if (isChecking) return;
    const rawLines = (domainsInput.value || '').split('\n');
    const list = [];

    rawLines.forEach((line) => {
      const clean = cleanDomainName(line);
      if (clean && isValidDomain(clean) && !list.includes(clean)) {
        list.push(clean);
      }
    });

    if (list.length === 0) {
      showInputError('Please enter at least one valid domain name (e.g. example.com).');
      if (domainsInput) domainsInput.focus();
      return;
    }

    if (list.length > MAX_BATCH) {
      showInputError(`Maximum ${MAX_BATCH} domains can be checked per batch; inspecting the first ${MAX_BATCH} domains.`);
      list.length = MAX_BATCH;
    } else {
      showInputError('');
    }

    isChecking = true;
    runCheckBtn.disabled = true;
    runCheckBtn.classList.add('opacity-75', 'cursor-not-allowed');
    progressContainer.classList.remove('hidden');
    progressBar.style.width = '0%';
    progressText.textContent = `Checking 0 of ${list.length} domains...`;

    checkedDomains = [];

    for (let i = 0; i < list.length; i++) {
      const dom = list[i];
      const pct = Math.round((i / list.length) * 100);
      progressBar.style.width = `${pct}%`;
      progressText.textContent = `Checking ${i + 1} of ${list.length} domains (${pct}%)...`;
      currentDomainStatus.textContent = `Querying RDAP, Wayback Machine & DNS for: ${dom}`;

      const result = await inspectDomain(dom);
      checkedDomains.push(result);
    }

    progressBar.style.width = '100%';
    progressText.textContent = 'Domain audit complete!';
    currentDomainStatus.textContent = 'Finished RDAP age, Wayback history & spam risk checks.';

    renderResults(checkedDomains);

    setTimeout(() => {
      progressContainer.classList.add('hidden');
      isChecking = false;
      runCheckBtn.disabled = false;
      runCheckBtn.classList.remove('opacity-75', 'cursor-not-allowed');
    }, 500);
  }

  function loadSample() {
    showInputError('');
    domainsInput.value = SAMPLE_EXPIRED_DOMAINS.join('\n');
    runCheck();
  }

  function clearForm() {
    showInputError('');
    domainsInput.value = '';
    checkedDomains = [];
    resultsTableBody.innerHTML = '';
    summarySection.classList.add('hidden');
    resultsContainer.classList.add('hidden');
    emptyState.classList.remove('hidden');
  }

  function init() {
    initElements();
    if (runCheckBtn) runCheckBtn.addEventListener('click', runCheck);
    if (loadSampleBtn) loadSampleBtn.addEventListener('click', loadSample);
    if (clearBtn) clearBtn.addEventListener('click', clearForm);
    if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportCsv);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
