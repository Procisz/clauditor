import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pages } from '../../../src/pages/index.js';
import { inRange, previousRange, sessionSummaries } from '../../../src/core/metrics.js';
import { state } from '../../../src/core/state.js';
import { sessionName } from '../../../src/core/utils.js';
import { setLang, t } from '../../../src/i18n/index.js';
import messages from '../../../src/i18n/messages/index.js';
import { destroyAllCharts } from '../../../src/ui/charts.js';
import ApexCharts from '../../mocks/apexcharts.js';
import { click, flush, input, mountPanel } from '../../helpers/dom.js';
import { entryCostingAtLeast, fixtureDurations, fixtureEntries, makeEntry } from '../../helpers/fixtures.js';

const HOSTS = {
  overview: ['ov-cost-trend', 'ov-token-trend', 'ov-model-mix', 'ov-top-projects', 'ov-hour-weekday', 'ov-calendar'],
  today: ['td-hourly', 'td-cumulative', 'td-model', 'td-tokens', 'td-response', 'td-cache', 'td-timeline', 'td-calls'],
  models: ['md-share', 'md-over-time', 'md-cost-per-request', 'md-token-mix', 'md-effort'],
  projects: ['pj-treemap', 'pj-over-time', 'pj-cost-vs-sessions', 'pj-models'],
  sessions: ['ss-length', 'ss-cost-dist', 'ss-agent-types', 'ss-subagent-share', 'ss-per-bucket', 'ss-source'],
  costs: ['cs-average', 'cs-token-trend', 'cs-budget', 'cs-forecast', 'cs-token-cost', 'cs-cache', 'cs-weekday', 'cs-tokens'],
};

const APEX_HOSTS = {
  overview: ['ov-cost-trend', 'ov-token-trend', 'ov-model-mix', 'ov-top-projects'],
  today: ['td-hourly', 'td-cumulative', 'td-model', 'td-tokens', 'td-response', 'td-cache', 'td-timeline', 'td-calls'],
  models: ['md-share', 'md-over-time', 'md-cost-per-request', 'md-token-mix', 'md-effort'],
  projects: ['pj-treemap', 'pj-over-time', 'pj-cost-vs-sessions', 'pj-models'],
  sessions: ['ss-length', 'ss-cost-dist', 'ss-agent-types', 'ss-subagent-share', 'ss-per-bucket', 'ss-source'],
  costs: ['cs-token-trend', 'cs-forecast', 'cs-token-cost', 'cs-cache', 'cs-weekday'],
};

const ROUTE_ORDER = ['overview', 'today', 'models', 'projects', 'sessions', 'costs'];
const RANGE = { from: '2026-10-09', to: '2026-10-15', view: 'daily' };

function makeContext(all, overrides = {}) {
  const previous = previousRange(RANGE);
  state.allEntries = all;
  state.allDurations = fixtureDurations();
  return {
    entries: inRange(all, RANGE),
    allEntries: all,
    durations: state.allDurations,
    range: RANGE,
    previous: { ...previous, entries: inRange(all, previous) },
    markup: 1,
    budget: 0,
    today: '2026-10-15',
    rerender: vi.fn(),
    openSession: vi.fn(),
    ...overrides,
  };
}

async function renderPage(page, ctx) {
  const mount = mountPanel(page.id);
  page.render(mount, ctx);
  await flush();
  return mount;
}

const cardTitles = (mount) => [...mount.querySelectorAll('.card-title')].map((el) => el.textContent.trim());

beforeEach(() => {
  destroyAllCharts();
  ApexCharts.reset();
  state.selectedDate = '2026-10-15';
  state.view = 'daily';
  state.openRows = {};
  state.markup = 1;
  state.budget = 0;
  state.sessionTitles = new Map();
});

describe('page registry', () => {
  it('lists the six pages in route order', () => {
    expect(pages.map((p) => p.id)).toEqual(ROUTE_ORDER);
  });

  it.each(ROUTE_ORDER)('page %s follows the page contract', (id) => {
    const page = pages.find((p) => p.id === id);
    expect(page.titleKey).toBe(`nav.${id}`);
    expect(page.icon).toMatch(/^i-/);
    expect(typeof page.render).toBe('function');
    expect(typeof page.usesRange).toBe('boolean');
  });

  it('is the only page that ignores the period bar: Today', () => {
    expect(pages.filter((p) => !p.usesRange).map((p) => p.id)).toEqual(['today']);
  });
});

describe.each(ROUTE_ORDER)('%s page', (id) => {
  const page = () => pages.find((p) => p.id === id);

  it('renders the fixture entries without throwing and creates its chart hosts', async () => {
    const mount = await renderPage(page(), makeContext(fixtureEntries()));
    for (const host of HOSTS[id]) expect(mount.querySelector(`#${host}`), host).not.toBeNull();
  });

  it('draws charts into its chart hosts', async () => {
    const mount = await renderPage(page(), makeContext(fixtureEntries()));
    for (const host of APEX_HOSTS[id]) {
      const chart = ApexCharts.instances.find((c) => c.el?.id === host);
      expect(chart, host).toBeDefined();
      expect(mount.contains(chart.el)).toBe(true);
    }
  });

  it('renders with no entries without throwing', async () => {
    const mount = await renderPage(page(), makeContext([], { entries: [], previous: { from: '2026-10-02', to: '2026-10-08', entries: [] } }));
    expect(mount.textContent.trim()).not.toBe('');
  });

  it('renders with a markup and a budget set', async () => {
    state.markup = 1.5;
    state.budget = 40;
    const ctx = makeContext(fixtureEntries(), { markup: 1.5, budget: 40 });
    const mount = await renderPage(page(), ctx);
    for (const host of HOSTS[id]) expect(mount.querySelector(`#${host}`), host).not.toBeNull();
  });

  it('renders in the weekly and monthly views', async () => {
    for (const view of ['weekly', 'monthly']) {
      state.view = view;
      const mount = await renderPage(page(), makeContext(fixtureEntries(), { range: { ...RANGE, view } }));
      expect(mount.children.length).toBeGreaterThan(0);
      document.body.innerHTML = '';
    }
  });

  it('shows its card titles in Hungarian after switching the language', async () => {
    const english = cardTitles(await renderPage(page(), makeContext(fixtureEntries())));
    document.body.innerHTML = '';
    destroyAllCharts();
    setLang('hu');
    const hungarian = cardTitles(await renderPage(page(), makeContext(fixtureEntries())));
    const huTexts = new Set(Object.values(messages.hu));
    expect(hungarian).toHaveLength(english.length);
    expect(hungarian.length).toBeGreaterThan(0);
    for (const title of hungarian) expect(huTexts.has(title) || title.includes(' · '), title).toBe(true);
    expect(hungarian).not.toEqual(english);
  });
});

const EMPTY_MESSAGE = { models: 'common.noData', projects: 'common.noData', sessions: 'sessions.noSessions', costs: 'common.noData' };

describe.each(Object.keys(EMPTY_MESSAGE))('%s page without entries', (id) => {
  const page = () => pages.find((p) => p.id === id);
  const empty = () => makeContext([], { entries: [], previous: { from: '2026-10-02', to: '2026-10-08', entries: [] } });

  it('shows only an empty state with the page title and no chart', async () => {
    const mount = await renderPage(page(), empty());
    expect(mount.querySelectorAll('.card')).toHaveLength(1);
    expect(mount.textContent).toContain(t(`nav.${id}`));
    expect(mount.textContent).toContain(messages.en[EMPTY_MESSAGE[id]]);
    expect(ApexCharts.instances).toHaveLength(0);
  });

  it('shows the empty state in Hungarian', async () => {
    setLang('hu');
    const mount = await renderPage(page(), empty());
    expect(mount.textContent).toContain(messages.hu[`nav.${id}`]);
    expect(mount.textContent).toContain(messages.hu[EMPTY_MESSAGE[id]]);
  });
});

describe('Costs token usage over time chart', () => {
  const costs = () => pages.find((p) => p.id === 'costs');
  const TOKEN_KEY = 'clauditor_token_trend_type';
  const AVERAGE_KEY = 'clauditor_average_type';
  const DAYS = { from: '2026-10-09', to: '2026-10-11', view: 'daily' };
  const WEEKS = { from: '2026-10-05', to: '2026-10-18', view: 'daily' };
  const A = makeEntry({ ts: '2026-10-09T10:00:00Z', sessionId: 'sess-a', slug: 'alpha', input: 1000, output: 200, cacheWrite: 300, cacheWrite1h: 100, cacheRead: 4000 });
  const B = makeEntry({ ts: '2026-10-09T15:00:00Z', sessionId: 'sess-b', slug: 'beta', input: 500, output: 100, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0 });
  const C = makeEntry({ ts: '2026-10-11T08:00:00Z', sessionId: 'sess-c', slug: 'gamma', input: 0, output: 50, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 2000 });
  const ALL = [A, B, C];
  const ctxFor = (all, range) => makeContext(all, {
    range,
    entries: inRange(all, range),
    previous: { from: '', to: '', entries: [] },
  });
  const tokenChart = (mount) => ApexCharts.instances
    .filter((c) => c.el?.id === 'cs-token-trend' && mount.contains(c.el))
    .at(-1);
  const series = (mount) => tokenChart(mount).opts.series[0].data;
  const cardOf = (mount, id) => mount.querySelector(`#${id}`).closest('.card');
  const tokenSelect = (mount) => cardOf(mount, 'cs-token-trend').querySelector('.tt-select');
  const averageSelect = (mount) => cardOf(mount, 'cs-average').querySelector('.avg-select');
  const chooseTokenType = (mount, id) => {
    const select = tokenSelect(mount);
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const renderTokens = (all, range, type) => {
    if (type) localStorage.setItem(TOKEN_KEY, type);
    return renderPage(costs(), ctxFor(all, range));
  };

  it('draws one column series named Total tokens into the token chart', async () => {
    const mount = await renderTokens(ALL, DAYS);
    const chart = tokenChart(mount);
    expect(chart).toBeDefined();
    expect(chart.opts.chart.type).toBe('bar');
    expect(chart.opts.series).toHaveLength(1);
    expect(chart.opts.series[0].name).toBe('Total tokens');
  });

  it('groups by month when nothing is saved, one column for the month of the range', async () => {
    const mount = await renderTokens(ALL, DAYS);
    expect(tokenSelect(mount).value).toBe('month');
    expect(series(mount)).toEqual([8150]);
    expect(tokenChart(mount).opts.xaxis.categories).toHaveLength(1);
  });

  it('groups by quarter with one column for the quarter of the range', async () => {
    const mount = await renderTokens(ALL, WEEKS, 'quarter');
    expect(series(mount)).toEqual([8150]);
    expect(tokenChart(mount).opts.xaxis.categories).toHaveLength(1);
  });

  it('groups by month with one column per month, ignoring the range view', async () => {
    const mount = await renderTokens(ALL, WEEKS, 'month');
    expect(series(mount)).toEqual([8150]);
    expect(tokenChart(mount).opts.xaxis.categories).toHaveLength(1);
  });

  it('groups by week, one column per week of the range', async () => {
    const mount = await renderTokens(ALL, WEEKS, 'week');
    expect(series(mount)).toEqual([8150, 0]);
    expect(tokenChart(mount).opts.xaxis.categories).toHaveLength(2);
  });

  it('groups by day and counts a day without entries as zero', async () => {
    const mount = await renderTokens(ALL, DAYS, 'day');
    expect(series(mount)).toEqual([6100, 0, 2050]);
    expect(tokenChart(mount).opts.xaxis.categories).toHaveLength(3);
  });

  it('gives one column per session in start order with the session names as categories', async () => {
    const mount = await renderTokens(ALL, DAYS, 'session');
    expect(series(mount)).toEqual([5500, 600, 2050]);
    expect(tokenChart(mount).opts.xaxis.categories).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('counts the one hour part of a cache write once, inside the cache write total', async () => {
    const onlyWrite = makeEntry({ ts: '2026-10-10T10:00:00Z', input: 0, output: 0, cacheWrite: 300, cacheWrite1h: 300, cacheRead: 0 });
    const mount = await renderTokens([onlyWrite], DAYS, 'day');
    expect(series(mount)).toEqual([0, 300, 0]);
  });

  it('counts only the entries inside the selected range', async () => {
    const later = { from: '2026-10-10', to: '2026-10-11', view: 'daily' };
    const mount = await renderTokens(ALL, later, 'day');
    expect(series(mount)).toEqual([0, 2050]);
  });

  it('draws zeros without NaN when no entry falls in the selected range', async () => {
    const empty = { from: '2026-10-20', to: '2026-10-22', view: 'daily' };
    const mount = await renderTokens(ALL, empty, 'day');
    const data = series(mount);
    expect(data).toEqual([0, 0, 0]);
    expect(data.every(Number.isFinite)).toBe(true);
    expect(mount.textContent).not.toContain('NaN');
  });

  it('shows the saved grouping in the dropdown and draws it on render', async () => {
    const mount = await renderTokens(ALL, DAYS, 'day');
    expect(tokenSelect(mount).value).toBe('day');
    expect(series(mount)).toEqual([6100, 0, 2050]);
  });

  it('falls back to month when the saved grouping is not a known type', async () => {
    localStorage.setItem(TOKEN_KEY, 'hourly');
    const mount = await renderPage(costs(), ctxFor(ALL, DAYS));
    expect(tokenSelect(mount).value).toBe('month');
    expect(series(mount)).toEqual([8150]);
  });

  it('redraws and saves the choice when the dropdown changes', async () => {
    const mount = await renderTokens(ALL, DAYS);
    chooseTokenType(mount, 'day');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('day');
    expect(series(mount)).toEqual([6100, 0, 2050]);
  });

  it('keeps the token and average dropdowns independent of each other', async () => {
    localStorage.setItem(AVERAGE_KEY, 'session');
    const mount = await renderTokens(ALL, DAYS);
    chooseTokenType(mount, 'week');
    expect(localStorage.getItem(TOKEN_KEY)).toBe('week');
    expect(localStorage.getItem(AVERAGE_KEY)).toBe('session');
    expect(averageSelect(mount).value).toBe('session');
    expect(tokenSelect(mount).value).toBe('week');
  });

  it('places the average card first and the token chart second, both before the budget card', async () => {
    const mount = await renderTokens(ALL, DAYS);
    const items = [...mount.querySelector('.grid12').children];
    expect(items.indexOf(cardOf(mount, 'cs-average'))).toBe(0);
    expect(items.indexOf(cardOf(mount, 'cs-token-trend'))).toBe(1);
    expect(items.indexOf(cardOf(mount, 'cs-budget'))).toBeGreaterThan(1);
  });

  it('keeps the token usage and monthly totals cards on the page', async () => {
    const mount = await renderTokens(ALL, DAYS);
    const titles = cardTitles(mount);
    expect(titles).toContain('Token usage');
    expect(titles).toContain('Monthly totals');
    expect(mount.querySelector('#cs-tokens')).not.toBeNull();
  });

  it('shows the token chart title, series name and dropdown labels in Hungarian', async () => {
    setLang('hu');
    const mount = await renderTokens(ALL, DAYS);
    expect(cardTitles(mount)).toContain(messages.hu['costs.tokenTrend.title']);
    expect(series(mount)).toEqual([8150]);
    expect(tokenChart(mount).opts.series[0].name).toBe(messages.hu['costs.tokenTrend.series']);
    expect(tokenSelect(mount).getAttribute('aria-label')).toBe(messages.hu['costs.tokenTrend.typeLabel']);
    expect([...tokenSelect(mount).options].map((o) => o.textContent)).toEqual(
      ['session', 'quarter', 'month', 'week', 'day'].map((id) => messages.hu[`costs.avg.type.${id}`]),
    );
  });
});

describe('Today page', () => {
  const today = () => pages.find((p) => p.id === 'today');

  it('navigates to the previous day and asks for a re-render', async () => {
    const ctx = makeContext(fixtureEntries());
    const mount = await renderPage(today(), ctx);
    expect(mount.querySelector('#td-next').disabled).toBe(true);
    click(mount.querySelector('#td-prev'));
    expect(state.selectedDate).toBe('2026-10-14');
    expect(ctx.rerender).toHaveBeenCalledTimes(1);
  });

  it('opens on the chosen day and enables the next and today buttons', async () => {
    state.selectedDate = '2026-10-14';
    const mount = await renderPage(today(), makeContext(fixtureEntries()));
    expect(mount.querySelector('#td-picker').value).toBe('2026-10-14');
    expect(mount.querySelector('#td-next').disabled).toBe(false);
    expect(mount.querySelector('#td-jump').disabled).toBe(false);
  });

  it('jumps back to today', async () => {
    state.selectedDate = '2026-10-12';
    const ctx = makeContext(fixtureEntries());
    const mount = await renderPage(today(), ctx);
    click(mount.querySelector('#td-jump'));
    expect(state.selectedDate).toBe('2026-10-15');
    expect(ctx.rerender).toHaveBeenCalled();
  });

  it('falls back to today when the selected day is in the future or invalid', async () => {
    state.selectedDate = '2027-01-01';
    const mount = await renderPage(today(), makeContext(fixtureEntries()));
    expect(state.selectedDate).toBe('2026-10-15');
    expect(mount.querySelector('#td-picker').value).toBe('2026-10-15');
    state.selectedDate = 'garbage';
    document.body.innerHTML = '';
    const again = await renderPage(today(), makeContext(fixtureEntries()));
    expect(again.querySelector('#td-picker').value).toBe('2026-10-15');
  });
});

describe('table pages', () => {
  const find = (id) => pages.find((p) => p.id === id);

  it('Models keeps expanded rows in state.openRows.models as a Set', async () => {
    const mount = await renderPage(find('models'), makeContext(fixtureEntries()));
    const row = mount.querySelector('tr.dt-row');
    expect(row).not.toBeNull();
    click(row);
    expect(state.openRows.models).toBeInstanceOf(Set);
    expect(state.openRows.models.has(row.dataset.rowId)).toBe(true);
  });

  it('Projects keeps expanded rows in state.openRows.projects as a Set', async () => {
    const mount = await renderPage(find('projects'), makeContext(fixtureEntries()));
    const row = mount.querySelector('tr.dt-row');
    expect(row).not.toBeNull();
    click(row);
    expect(state.openRows.projects).toBeInstanceOf(Set);
    expect(state.openRows.projects.has(row.dataset.rowId)).toBe(true);
  });

  it('Models reopens a row that was open before', async () => {
    const first = await renderPage(find('models'), makeContext(fixtureEntries()));
    const rowId = first.querySelector('tr.dt-row').dataset.rowId;
    click(first.querySelector('tr.dt-row'));
    document.body.innerHTML = '';
    const second = await renderPage(find('models'), makeContext(fixtureEntries()));
    expect(second.querySelector(`tr.dt-row[data-row-id="${rowId}"]`).getAttribute('aria-expanded')).toBe('true');
  });

  it('Models lists the models of the period with the most expensive first', async () => {
    const entries = [
      makeEntry({ ts: '2026-10-15T08:00:00Z', model: 'gpt-oss:20b', input: 5000, output: 100 }),
      makeEntry({ ts: '2026-10-15T08:10:00Z', input: 100, output: 100 }),
    ];
    const mount = await renderPage(find('models'), makeContext(entries));
    const rows = [...mount.querySelectorAll('tr.dt-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('opus');
  });

  it('Sessions shows the sessions table and the agent types table', async () => {
    const mount = await renderPage(find('sessions'), makeContext(fixtureEntries()));
    expect(mount.querySelectorAll('.dtable')).toHaveLength(2);
  });
});

describe('table search and quick filter chips on the pages', () => {
  const find = (id) => pages.find((p) => p.id === id);
  const TABLE_ENTRIES = () => [
    entryCostingAtLeast(2, { sessionId: 'opus-code-01', cwd: '/work/alpha', entrypoint: 'cli', model: 'claude-opus-999', ts: '2026-10-15T08:00:00.000Z' }),
    makeEntry({ sessionId: 'haiku-alpha-05', cwd: '/work/alpha', model: 'claude-haiku-999', ts: '2026-10-15T08:30:00.000Z' }),
    makeEntry({ sessionId: 'haiku-code-02', cwd: '/work/beta', entrypoint: 'claude-desktop', model: 'claude-haiku-999', ts: '2026-10-15T09:00:00.000Z' }),
    makeEntry({ sessionId: 'sonnet-cowork-03', cwd: '', sessionKind: 'cowork', entrypoint: 'claude-desktop', model: 'claude-sonnet-999', ts: '2026-10-15T10:00:00.000Z' }),
    makeEntry({ sessionId: 'opus-cowork-04', cwd: '', sessionKind: 'cowork', entrypoint: 'claude-desktop', model: 'claude-opus-999', ts: '2026-10-15T11:00:00.000Z' }),
  ];
  const parentTable = (mount) => mount.querySelector('.dtable');
  const parentChips = (table) => [...table.querySelectorAll('.sub-filter-chip')].filter((b) => !b.closest('.dt-panel-content'));
  const chipLabels = (table) => parentChips(table).map((b) => b.textContent);
  const parentChip = (table, label) => parentChips(table).find((b) => b.textContent === label);
  const rowNames = (table) => [...table.querySelectorAll('tr.dt-row')].map((tr) => tr.children[1].textContent);
  const subRows = (table) => table.querySelectorAll('.dt-panel-content .sub-tbl tbody tr[data-i]');

  describe('Models', () => {
    it('offers the family and type chips of the models', async () => {
      const mount = await renderPage(find('models'), makeContext(TABLE_ENTRIES()));
      expect(chipLabels(parentTable(mount))).toEqual(['Opus', 'Sonnet', 'Haiku', 'Code', 'Cowork']);
    });

    it('keeps only the Haiku model with the Haiku chip', async () => {
      const mount = await renderPage(find('models'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(parentChip(table, 'Haiku'));
      expect(rowNames(table)).toEqual(['haiku']);
    });

    it('keeps the models used by Cowork sessions with the Cowork chip', async () => {
      const mount = await renderPage(find('models'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(parentChip(table, 'Cowork'));
      expect(rowNames(table)).toEqual(['opus', 'sonnet']);
    });

    it('shows no model for Cowork and Haiku together', async () => {
      const mount = await renderPage(find('models'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(parentChip(table, 'Cowork'));
      click(parentChip(table, 'Haiku'));
      expect(table.querySelector('tbody').textContent).toBe('No matches');
    });

    it('gives an expanded model row a search of its own sessions', async () => {
      const mount = await renderPage(find('models'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(table.querySelector('tr.dt-row[data-row-id="claude-opus-999"]'));
      const sub = table.querySelector('.dt-panel-content');
      expect(sub.querySelector('.sub-filter-input').placeholder).toBe('Search sessions');
      input(sub.querySelector('.sub-filter-input'), 'opus-cowork');
      expect(subRows(table)).toHaveLength(1);
      expect(table.querySelectorAll('tr.dt-row')).toHaveLength(3);
    });
  });

  describe('Projects', () => {
    it('offers the type and family chips of the projects', async () => {
      const mount = await renderPage(find('projects'), makeContext(TABLE_ENTRIES()));
      expect(chipLabels(parentTable(mount))).toEqual(['Code', 'Cowork', 'Opus', 'Sonnet', 'Haiku']);
    });

    it('keeps the Cowork tasks with the Cowork chip', async () => {
      const mount = await renderPage(find('projects'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(parentChip(table, 'Cowork'));
      expect(rowNames(table).sort()).toEqual(['opus-cow', 'sonnet-c']);
    });

    it('keeps the projects that used Haiku with the Haiku chip', async () => {
      const mount = await renderPage(find('projects'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(parentChip(table, 'Haiku'));
      expect(rowNames(table).sort()).toEqual(['alpha', 'beta']);
    });

    it('searches the project names', async () => {
      const mount = await renderPage(find('projects'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      input(table.querySelector('.sub-filter-input'), 'beta');
      expect(rowNames(table)).toEqual(['beta']);
    });

    it('gives an expanded project row a search of its own sessions', async () => {
      const mount = await renderPage(find('projects'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      click(table.querySelector('tr.dt-row[data-row-id="/work/alpha"]'));
      input(table.querySelector('.dt-panel-content .sub-filter-input'), 'haiku-alpha');
      expect(subRows(table)).toHaveLength(1);
      expect(table.querySelectorAll('tr.dt-row')).toHaveLength(4);
    });
  });

  describe('Sessions', () => {
    it('offers the type, source, family and expensive chips', async () => {
      const mount = await renderPage(find('sessions'), makeContext(TABLE_ENTRIES()));
      expect(chipLabels(parentTable(mount))).toEqual(['Code', 'Cowork', 'CLI', 'Desktop app', 'Opus', 'Sonnet', 'Haiku', 'Expensive only']);
    });

    it('keeps the default cost order after a chip is turned on and off', async () => {
      const entries = TABLE_ENTRIES();
      const mount = await renderPage(find('sessions'), makeContext(entries));
      const table = parentTable(mount);
      const costOrder = sessionSummaries(entries, 1)
        .sort((a, b) => b.final - a.final)
        .map((s) => sessionName(s.sessionId, s.slug));
      expect(rowNames(table)).toEqual(costOrder);
      click(parentChip(table, 'Desktop app'));
      expect(rowNames(table)).toEqual([sessionName('haiku-code-02', '')]);
      click(parentChip(table, 'Desktop app'));
      expect(rowNames(table)).toEqual(costOrder);
    });

    it('searches sessions by their id', async () => {
      const mount = await renderPage(find('sessions'), makeContext(TABLE_ENTRIES()));
      const table = parentTable(mount);
      input(table.querySelector('.sub-filter-input'), 'opus-cowork');
      expect(rowNames(table)).toEqual([sessionName('opus-cowork-04', '')]);
    });

    it('gives the agent types table a search but no chips', async () => {
      const mount = await renderPage(find('sessions'), makeContext(TABLE_ENTRIES()));
      const agentInput = mount.querySelector('input[placeholder="Search agent types"]');
      expect(agentInput).not.toBeNull();
      expect(agentInput.closest('.dtable').querySelector('.sub-filter-chip')).toBeNull();
    });
  });
});
