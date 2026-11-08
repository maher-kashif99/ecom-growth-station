/* Ecom Growth Station - private team workspace (Supabase Auth + RLS) */
(function () {
  'use strict';

  var CFG = window.EGS_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };

  if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY || !window.supabase) {
    $('notConfigured').hidden = false;
    $('authView').hidden = true;
    $('appView').hidden = true;
    return;
  }

  var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

  var TYPE_LABELS = { product_hunting: 'Product hunting', listing: 'Listing', management: 'Management', general: 'General' };
  var TASK_STATUS = {
    todo: 'To do', in_progress: 'In progress', submitted: 'Awaiting review',
    approved: 'Approved', changes_requested: 'Changes requested', cancelled: 'Cancelled'
  };
  var REPORT_STATUS = { submitted: 'Awaiting review', approved: 'Approved', changes_requested: 'Changes requested' };
  var PRIORITY_LABELS = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
  var CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AUD', 'AED', 'PKR', 'INR', 'SAR'];

  var state = {
    me: null,
    isAdmin: false,
    memberships: [],
    teams: [],
    tasks: [],
    reports: [],
    members: [],
    users: [],
    usersLoaded: false,
    view: 'overview',
    editingTask: null,
    editingTeam: null,
    submitTaskId: null,
    reviewReportId: null,
    transferReportId: null,
    busy: false
  };

  var taskModal = new bootstrap.Modal($('taskModal'));
  var submitModal = new bootstrap.Modal($('submitModal'));
  var reportModal = new bootstrap.Modal($('reportModal'));
  var transferModal = new bootstrap.Modal($('transferModal'));
  var teamModal = new bootstrap.Modal($('teamModal'));
  var memberModal = new bootstrap.Modal($('memberModal'));

  /* ------------------------------------------------------------------ helpers */
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function clear(node) { if (node) node.textContent = ''; }
  function trim(value) { return String(value == null ? '' : value).trim(); }
  function option(value, label) {
    var node = document.createElement('option');
    node.value = value;
    node.textContent = label;
    return node;
  }
  function actionButton(text, handler, cls) {
    var node = el('button', 'btn-mini ' + (cls || ''), text);
    node.type = 'button';
    if (handler) node.addEventListener('click', handler);
    return node;
  }
  function pill(text, cls) { return el('span', 'pill ' + (cls || ''), text); }
  function fmtDate(value) {
    if (!value) return '';
    var parts = String(value).slice(0, 10).split('-');
    if (parts.length !== 3) return value;
    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(value) {
    if (!value) return '';
    return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function money(value, currency) {
    if (value === null || value === undefined || value === '') return '—';
    var number = Number(value);
    if (!isFinite(number)) return String(value);
    return (currency ? currency + ' ' : '') + number.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function slugify(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  }
  function safeHttpUrl(value) {
    return /^https?:\/\//i.test(trim(value)) ? trim(value) : null;
  }
  function tableMissing(error) {
    var text = error ? ((error.message || '') + ' ' + (error.details || '') + ' ' + (error.hint || '')) : '';
    return /could not find the table|schema cache|does not exist|PGRST205|PGRST202|42P01/i.test(text);
  }
  function fillInfo(node, label, text) {
    if (!node) return;
    node.textContent = '';
    if (label) {
      var strong = el('strong', '', label);
      node.appendChild(strong);
      node.appendChild(document.createTextNode(' '));
    }
    node.appendChild(document.createTextNode(text || ''));
    node.hidden = false;
  }
  function emptyState(container, title, text) {
    var box = el('div', 'ws-empty');
    box.appendChild(el('p', '', title));
    if (text) box.appendChild(el('p', '', text));
    container.appendChild(box);
  }
  var toastTimer = null;
  function toast(message, isError) {
    var node = $('wsToast');
    node.textContent = message;
    node.classList.toggle('error', !!isError);
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.hidden = true; }, 4600);
  }

  function teamById(id) {
    for (var i = 0; i < state.teams.length; i++) if (state.teams[i].id === id) return state.teams[i];
    return null;
  }
  function teamLabel(id) {
    var team = teamById(id);
    if (!team) return 'Unknown team';
    if (team.parent_id) {
      var parent = teamById(team.parent_id);
      return (parent ? parent.name + ' → ' : '') + team.name;
    }
    return team.name;
  }
  function taskById(id) {
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === id) return state.tasks[i];
    return null;
  }
  function reportById(id) {
    for (var i = 0; i < state.reports.length; i++) if (state.reports[i].id === id) return state.reports[i];
    return null;
  }
  function latestReport(taskId) {
    var best = null;
    state.reports.forEach(function (report) {
      if (report.task_id !== taskId) return;
      if (!best || new Date(report.created_at).getTime() >= new Date(best.created_at).getTime()) best = report;
    });
    return best;
  }
  function productsOf(report) {
    if (!report || !report.data || !Array.isArray(report.data.products)) return [];
    return report.data.products.filter(function (product) { return product && typeof product === 'object'; });
  }
  function taskForReport(report) { return report ? taskById(report.task_id) : null; }
  function typeOfReport(report) {
    var task = taskForReport(report);
    return task ? task.task_type : 'general';
  }
  function reportTitle(report) {
    if (!report) return 'Report';
    if (trim(report.title)) return report.title;
    var task = taskForReport(report);
    return task ? task.title : 'Report';
  }
  function memberName(userId) {
    if (!userId) return 'Unassigned';
    for (var i = 0; i < state.members.length; i++) {
      if (state.members[i].user_id === userId) {
        var member = state.members[i];
        return trim(member.full_name) || member.email || 'Team member';
      }
    }
    return 'Team member';
  }
  function memberEmail(userId) {
    for (var i = 0; i < state.members.length; i++) {
      if (state.members[i].user_id === userId) return state.members[i].email || '';
    }
    return '';
  }
  function memberLabel(member) {
    return trim(member.full_name) || member.email || 'Team member';
  }
  function membershipTeamIds() {
    var ids = {};
    state.memberships.forEach(function (membership) { ids[membership.team_id] = true; });
    return ids;
  }
  function filterTeams() {
    if (state.isAdmin) return state.teams.slice();
    var ids = membershipTeamIds();
    state.tasks.forEach(function (task) {
      if (task.assigned_to === state.me.id) ids[task.team_id] = true;
    });
    state.reports.forEach(function (report) {
      if (report.author_id === state.me.id) ids[report.team_id] = true;
    });
    return state.teams.filter(function (team) { return ids[team.id]; });
  }
  function sortedTeams(teams) {
    return teams.slice().sort(function (a, b) {
      var aRoot = a.parent_id ? teamById(a.parent_id) : a;
      var bRoot = b.parent_id ? teamById(b.parent_id) : b;
      var aOrder = aRoot ? aRoot.sort_order : 100;
      var bOrder = bRoot ? bRoot.sort_order : 100;
      if (aOrder !== bOrder) return aOrder - bOrder;
      var aName = aRoot ? aRoot.name : a.name;
      var bName = bRoot ? bRoot.name : b.name;
      if (aName !== bName) return aName.localeCompare(bName);
      if (!!a.parent_id !== !!b.parent_id) return a.parent_id ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }
  function fillSelect(select, teams, includeAll, allLabel) {
    if (!select) return;
    var current = select.value;
    clear(select);
    if (includeAll) select.appendChild(option('', allLabel || 'All teams'));
    sortedTeams(teams).forEach(function (team) {
      select.appendChild(option(team.id, teamLabel(team.id)));
    });
    var found = false;
    for (var i = 0; i < select.options.length; i++) if (select.options[i].value === current) found = true;
    if (found && current) select.value = current;
  }
  function defaultTeamId() {
    var preferredSlugs = ['ebay-product-hunting', 'ebay-listing', 'ebay-management'];
    for (var s = 0; s < preferredSlugs.length; s++) {
      for (var i = 0; i < state.teams.length; i++) {
        if (state.teams[i].slug === preferredSlugs[s] && state.teams[i].active) return state.teams[i].id;
      }
    }
    for (var j = 0; j < state.teams.length; j++) if (state.teams[j].active) return state.teams[j].id;
    return '';
  }
  function syncSelects() {
    var filters = sortedTeams(filterTeams());
    fillSelect($('taskTeam'), filters, true, 'All teams');
    fillSelect($('reportTeam'), filters, true, 'All teams');
    fillSelect($('memberTeam'), filters, true, 'All teams');
    fillSelect($('taskTeamSel'), state.teams, false);
    fillSelect($('teamParent'), state.teams.filter(function (team) { return !team.parent_id; }), true, 'Top-level division');
    fillSelect($('memberTeamSel'), state.teams, false);
    fillSelect($('transferTarget'), state.teams.filter(function (team) { return team.active; }), false);
    if ($('taskTeamSel').options.length && !$('taskTeamSel').value) $('taskTeamSel').value = defaultTeamId();
    if ($('memberTeamSel').options.length && !$('memberTeamSel').value) $('memberTeamSel').value = defaultTeamId();
  }

  function adminOnlyVisibility() {
    document.querySelectorAll('[data-admin-only]').forEach(function (node) {
      node.hidden = !state.isAdmin;
    });
    $('wsAdminLink').hidden = !state.isAdmin;
  }

  /* --------------------------------------------------------------------- auth */
  function showAuth() {
    $('authView').hidden = false;
    $('appView').hidden = true;
    $('wsLogout').hidden = true;
  }
  function showApp() {
    $('authView').hidden = true;
    $('appView').hidden = false;
    $('wsLogout').hidden = false;
  }
  function resetWorkspace() {
    state.me = null;
    state.isAdmin = false;
    state.memberships = [];
    state.teams = [];
    state.tasks = [];
    state.reports = [];
    state.members = [];
    state.users = [];
    state.usersLoaded = false;
    $('wsUser').textContent = '';
    $('wsUser').title = '';
    $('wsRole').textContent = 'Member';
    $('wsRoleLine').textContent = '';
    $('accessNotice').hidden = true;
    $('setupNotice').hidden = true;
    $('appInner').hidden = true;
    showAuth();
  }

  $('wsLoginForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var email = trim($('wsLoginEmail').value);
    var password = $('wsLoginPass').value;
    var status = $('wsLoginStatus');
    if (!email || !password) { status.textContent = 'Enter your email and password.'; return; }
    $('wsLoginBtn').disabled = true;
    status.textContent = 'Signing in...';
    sb.auth.signInWithPassword({ email: email, password: password }).then(function (result) {
      $('wsLoginBtn').disabled = false;
      if (result.error) {
        status.textContent = /invalid/i.test(result.error.message) ? 'Invalid email or password.' : result.error.message;
        return;
      }
      $('wsLoginPass').value = '';
      status.textContent = '';
      enter(result.data.user).catch(function () {
        status.textContent = 'Signed in, but the workspace could not load. Refresh to try again.';
      });
    }, function () {
      $('wsLoginBtn').disabled = false;
      status.textContent = 'Network problem. Please try again.';
    });
  });

  $('wsLogout').addEventListener('click', function () {
    sb.auth.signOut().then(resetWorkspace, resetWorkspace);
  });

  sb.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') resetWorkspace();
  });

  function enter(user) {
    state.me = user;
    $('wsUser').textContent = user.email || '';
    $('wsUser').title = user.email || '';
    return Promise.all([
      sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle(),
      sb.from('team_members').select('team_id, role').eq('user_id', user.id)
    ]).then(function (results) {
      var adminResult = results[0];
      var memberResult = results[1];
      state.isAdmin = !adminResult.error && !!adminResult.data;
      state.memberships = (!memberResult.error && memberResult.data) ? memberResult.data : [];
      var isLead = state.memberships.some(function (membership) { return membership.role === 'lead'; });
      $('wsRole').textContent = state.isAdmin ? 'Admin' : (isLead ? 'Team lead' : 'Team member');
      $('wsRoleLine').textContent = state.isAdmin
        ? 'Admin access · all divisions, tasks and reports'
        : 'Signed in as ' + (user.email || 'team member') + ' · ' + state.memberships.length + ' team' + (state.memberships.length === 1 ? '' : 's');
      adminOnlyVisibility();
      showApp();

      if (memberResult.error && tableMissing(memberResult.error)) {
        $('setupNotice').hidden = false;
        $('accessNotice').hidden = true;
        $('appInner').hidden = true;
        return;
      }
      if (!state.isAdmin && !state.memberships.length) {
        $('accessNotice').hidden = false;
        $('appInner').hidden = true;
        return;
      }
      $('accessNotice').hidden = true;
      $('appInner').hidden = false;
      return loadAll();
    });
  }

  /* --------------------------------------------------------------------- data */
  function setBusy(busy) {
    state.busy = busy;
    ['wsRefresh', 'taskRefresh', 'reportRefresh', 'memberRefresh'].forEach(function (id) {
      var node = $(id);
      if (node) node.disabled = busy;
    });
  }

  function loadAll() {
    if (!state.me || state.busy) return Promise.resolve();
    setBusy(true);
    return Promise.all([
      sb.from('teams').select('*').order('sort_order', { ascending: true }).order('name', { ascending: true }),
      sb.from('workspace_tasks').select('*').order('created_at', { ascending: false }).limit(1000),
      sb.from('workspace_reports').select('*').order('created_at', { ascending: false }).limit(1000),
      sb.rpc('workspace_team_members', { p_team_id: null })
    ]).then(function (results) {
      var teamsResult = results[0];
      var tasksResult = results[1];
      var reportsResult = results[2];
      var membersResult = results[3];
      var errors = [teamsResult.error, tasksResult.error, reportsResult.error, membersResult.error].filter(Boolean);

      if (!teamsResult.error) state.teams = teamsResult.data || [];
      if (!tasksResult.error) state.tasks = tasksResult.data || [];
      if (!reportsResult.error) state.reports = reportsResult.data || [];
      if (!membersResult.error) state.members = membersResult.data || [];

      if (errors.length) {
        var missing = errors.some(tableMissing);
        $('setupNotice').hidden = !missing;
        toast(missing
          ? 'Workspace tables are missing. Run supabase/schema.sql in Supabase → SQL Editor.'
          : 'Could not load the workspace: ' + errors[0].message, true);
      } else {
        $('setupNotice').hidden = true;
      }

      if (!teamsResult.error) {
        syncSelects();
        renderAll();
      }
    }, function () {
      toast('Network problem while loading the workspace.', true);
    }).then(function () { setBusy(false); });
  }

  /* ------------------------------------------------------------------ render */
  function renderAll() {
    renderStats();
    renderOverview();
    renderTaskList();
    renderReportList();
    renderTeams();
    renderMembers();
    updateNavCounts();
  }

  function updateNavCounts() {
    var open = state.tasks.filter(function (task) {
      return task.status === 'todo' || task.status === 'in_progress' || task.status === 'changes_requested';
    }).length;
    var review = state.reports.filter(function (report) { return report.status === 'submitted'; }).length;
    var taskBadge = $('navTaskCount');
    var reportBadge = $('navReportCount');
    taskBadge.textContent = String(open);
    taskBadge.hidden = open === 0;
    reportBadge.textContent = String(review);
    reportBadge.hidden = review === 0;
  }

  function renderStats() {
    var open = state.tasks.filter(function (task) {
      return task.status === 'todo' || task.status === 'in_progress' || task.status === 'changes_requested';
    }).length;
    var review = state.tasks.filter(function (task) { return task.status === 'submitted'; }).length;
    var approved = state.tasks.filter(function (task) { return task.status === 'approved'; }).length;
    var products = state.reports.reduce(function (total, report) { return total + productsOf(report).length; }, 0);
    $('ovOpen').textContent = String(open);
    $('ovReview').textContent = String(review);
    $('ovApproved').textContent = String(approved);
    $('ovReports').textContent = String(state.reports.length);
    $('ovProducts').textContent = String(products);
  }

  function renderOverview() {
    var taskBox = $('ovTaskList');
    var reportBox = $('ovReportList');
    clear(taskBox);
    clear(reportBox);

    var tasks = state.tasks.slice();
    if (!state.isAdmin) {
      tasks = tasks.filter(function (task) { return task.assigned_to === state.me.id; });
    }
    tasks.sort(function (a, b) {
      var aDue = a.due_date ? new Date(a.due_date).getTime() : Infinity;
      var bDue = b.due_date ? new Date(b.due_date).getTime() : Infinity;
      if (aDue !== bDue) return aDue - bDue;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    tasks = tasks.filter(function (task) {
      return task.status !== 'approved' && task.status !== 'cancelled' && task.status !== 'submitted';
    }).slice(0, 5);
    if (!tasks.length) {
      emptyState(taskBox, state.isAdmin ? 'No open tasks.' : 'No tasks assigned to you yet.', state.isAdmin ? 'Create a task to get a team started.' : 'Your admin will assign work here.');
    } else {
      tasks.forEach(function (task) { taskBox.appendChild(miniTask(task)); });
    }

    var reports = state.reports.slice(0, 5);
    if (!reports.length) {
      emptyState(reportBox, 'No reports yet.', 'Submitted reports will appear here for review.');
    } else {
      reports.forEach(function (report) { reportBox.appendChild(miniReport(report)); });
    }
  }

  function miniTask(task) {
    var item = el('div', 'ws-item');
    var main = el('div', 'ws-item-main');
    var tags = el('div', 'ws-tag-row');
    tags.appendChild(pill(TYPE_LABELS[task.task_type] || task.task_type, 'type'));
    tags.appendChild(pill(TASK_STATUS[task.status] || task.status, 'st-' + task.status));
    main.appendChild(tags);
    main.appendChild(el('h3', '', task.title));
    main.appendChild(el('p', 'ws-meta', teamLabel(task.team_id) + ' · ' + (task.assigned_to ? memberName(task.assigned_to) : 'Unassigned') + (task.due_date ? ' · Due ' + fmtDate(task.due_date) : '')));
    item.appendChild(main);
    var actions = el('div', 'ws-item-actions');
    actions.appendChild(actionButton('Open', function () { openTask(task); }, 'small'));
    item.appendChild(actions);
    return item;
  }

  function miniReport(report) {
    var item = el('div', 'ws-item');
    var main = el('div', 'ws-item-main');
    var tags = el('div', 'ws-tag-row');
    tags.appendChild(pill(TYPE_LABELS[typeOfReport(report)] || 'Report', 'type'));
    tags.appendChild(pill(REPORT_STATUS[report.status] || report.status, 'st-' + report.status));
    main.appendChild(tags);
    main.appendChild(el('h3', '', reportTitle(report)));
    var count = productsOf(report).length;
    main.appendChild(el('p', 'ws-meta', teamLabel(report.team_id) + ' · ' + memberName(report.author_id) + ' · ' + fmtDateTime(report.created_at) + (count ? ' · ' + count + ' product' + (count === 1 ? '' : 's') : '')));
    item.appendChild(main);
    var actions = el('div', 'ws-item-actions');
    actions.appendChild(actionButton('View', function () { openReportModal(report.id); }, 'small'));
    item.appendChild(actions);
    return item;
  }

  function openTask(task) {
    if (!task) return;
    if (state.isAdmin) { openTaskModal(task); return; }
    if (task.assigned_to === state.me.id && (task.status === 'todo' || task.status === 'in_progress' || task.status === 'changes_requested')) {
      openSubmitModal(task.id, latestReport(task.id));
      return;
    }
    var report = latestReport(task.id);
    if (report) { openReportModal(report.id); return; }
    toast('This task is visible to your team but not assigned to you.');
  }

  function renderTaskList() {
    var box = $('taskList');
    if (!box) return;
    clear(box);
    var query = trim($('taskSearch').value).toLowerCase();
    var teamId = $('taskTeam').value;
    var status = $('taskStatus').value;
    var tasks = state.tasks.filter(function (task) {
      if (teamId && task.team_id !== teamId) return false;
      if (status && task.status !== status) return false;
      if (query) {
        var haystack = [task.title, task.instructions, teamLabel(task.team_id), task.assigned_to ? memberName(task.assigned_to) : ''].join(' ').toLowerCase();
        if (haystack.indexOf(query) === -1) return false;
      }
      return true;
    });
    $('taskCount').textContent = tasks.length ? 'Showing ' + tasks.length + ' task' + (tasks.length === 1 ? '' : 's') + '.' : '';
    if (!tasks.length) {
      emptyState(box, 'No tasks match this view.', state.isAdmin ? 'Create a task or clear the filters.' : 'Your admin will assign work here.');
      return;
    }
    tasks.forEach(function (task) { box.appendChild(taskCard(task)); });
  }

  function taskCard(task) {
    var card = el('article', 'ws-item');
    var main = el('div', 'ws-item-main');
    var tags = el('div', 'ws-tag-row');
    tags.appendChild(pill(TYPE_LABELS[task.task_type] || task.task_type, 'type'));
    tags.appendChild(pill(TASK_STATUS[task.status] || task.status, 'st-' + task.status));
    if (task.priority !== 'normal') tags.appendChild(pill(PRIORITY_LABELS[task.priority] || task.priority, 'pr-' + task.priority));
    if (task.source_task_id) tags.appendChild(pill('Transferred', 'transfer'));
    main.appendChild(tags);
    main.appendChild(el('h3', '', task.title));
    var attached = task.details && Array.isArray(task.details.products) ? task.details.products.length : 0;
    main.appendChild(el('p', 'ws-meta', teamLabel(task.team_id) + ' · ' + (task.assigned_to ? memberName(task.assigned_to) : 'Unassigned') + (task.due_date ? ' · Due ' + fmtDate(task.due_date) : '') + ' · ' + fmtDateTime(task.created_at) + (attached ? ' · ' + attached + ' product' + (attached === 1 ? '' : 's') + ' attached' : '')));
    if (trim(task.instructions)) main.appendChild(el('p', 'ws-desc', task.instructions.length > 190 ? task.instructions.slice(0, 190) + '…' : task.instructions));
    card.appendChild(main);

    var actions = el('div', 'ws-item-actions');
    var report = latestReport(task.id);
    if (report) {
      actions.appendChild(actionButton('View report', function () { openReportModal(report.id); }, 'small'));
    }
    if (state.isAdmin) {
      actions.appendChild(actionButton('Edit', function () { openTaskModal(task); }, 'small'));
    } else if (task.assigned_to === state.me.id && (task.status === 'todo' || task.status === 'in_progress' || task.status === 'changes_requested')) {
      actions.appendChild(actionButton(report ? 'Revise report' : 'Submit report', function () { openSubmitModal(task.id, report); }, 'small'));
    }
    card.appendChild(actions);
    return card;
  }

  function reportMatches(report) {
    var teamId = $('reportTeam').value;
    var type = $('reportType').value;
    var status = $('reportStatus').value;
    if (teamId && report.team_id !== teamId) return false;
    if (type && typeOfReport(report) !== type) return false;
    if (status && report.status !== status) return false;
    return true;
  }

  function filteredReports() { return state.reports.filter(reportMatches); }

  function renderReportList() {
    var box = $('reportList');
    if (!box) return;
    clear(box);
    var reports = filteredReports();
    $('reportCount').textContent = reports.length ? 'Showing ' + reports.length + ' report' + (reports.length === 1 ? '' : 's') + '.' : '';
    if (!reports.length) {
      emptyState(box, 'No reports match this view.', state.isAdmin ? 'Team submissions appear here for review.' : 'Submit a report from one of your tasks.');
      return;
    }
    reports.forEach(function (report) { box.appendChild(reportCard(report)); });
  }

  function reportCard(report) {
    var card = el('article', 'ws-item');
    var main = el('div', 'ws-item-main');
    var tags = el('div', 'ws-tag-row');
    tags.appendChild(pill(TYPE_LABELS[typeOfReport(report)] || 'Report', 'type'));
    tags.appendChild(pill(REPORT_STATUS[report.status] || report.status, 'st-' + report.status));
    main.appendChild(tags);
    main.appendChild(el('h3', '', reportTitle(report)));
    var products = productsOf(report);
    main.appendChild(el('p', 'ws-meta', teamLabel(report.team_id) + ' · ' + memberName(report.author_id) + ' · ' + fmtDateTime(report.created_at) + (products.length ? ' · ' + products.length + ' product' + (products.length === 1 ? '' : 's') : '')));
    if (trim(report.summary)) main.appendChild(el('p', 'ws-desc', report.summary.length > 170 ? report.summary.slice(0, 170) + '…' : report.summary));
    card.appendChild(main);
    var actions = el('div', 'ws-item-actions');
    actions.appendChild(actionButton('View', function () { openReportModal(report.id); }, 'small'));
    actions.appendChild(actionButton('Export', function () { exportReports([report]); }, 'small'));
    if (state.isAdmin && products.length) {
      actions.appendChild(actionButton('Transfer', function () { openTransferModal(report.id); }, 'small'));
    }
    card.appendChild(actions);
    return card;
  }

  function renderTeams() {
    var box = $('teamList');
    if (!box) return;
    clear(box);
    var visible;
    if (state.isAdmin) {
      visible = state.teams.slice();
    } else {
      visible = filterTeams();
    }
    if (!visible.length) {
      emptyState(box, 'No teams yet.', state.isAdmin ? 'Create a division or team to get started.' : 'Ask an admin to add you to a team.');
      return;
    }
    var rootIds = {};
    visible.forEach(function (team) { rootIds[team.parent_id || team.id] = true; });
    var roots = state.teams.filter(function (team) { return !team.parent_id && rootIds[team.id]; });
    roots.forEach(function (root) {
      var card = el('div', 'ws-team');
      var head = el('div', 'ws-team-head');
      var title = el('div', 'ws-team-title');
      title.appendChild(el('h3', '', root.name));
      title.appendChild(el('span', 'ws-division', root.division));
      if (!root.active) title.appendChild(pill('Inactive', 'st-cancelled'));
      head.appendChild(title);

      var memberIds = {};
      state.memberships.forEach(function (membership) { memberIds[membership.team_id] = true; });
      var canSeeRoster = state.isAdmin || memberIds[root.id];
      var actions = el('div', 'ws-team-actions');
      if (canSeeRoster) {
        var count = state.members.filter(function (member) { return member.team_id === root.id; }).length;
        actions.appendChild(el('span', 'ws-panel-note', count + ' member' + (count === 1 ? '' : 's')));
        actions.appendChild(actionButton('Members', function () {
          showView('members');
          $('memberTeam').value = root.id;
          renderMembers();
        }, 'small'));
      }
      if (state.isAdmin) {
        actions.appendChild(actionButton('Add sub-team', function () { openTeamModal(null, root.id); }, 'small'));
        actions.appendChild(actionButton('Edit', function () { openTeamModal(root); }, 'small'));
        actions.appendChild(actionButton('Delete', function () { deleteTeam(root); }, 'small danger'));
      }
      head.appendChild(actions);
      card.appendChild(head);
      if (trim(root.description)) {
        var note = el('p', 'ws-meta', root.description);
        note.style.padding = '0 1rem .7rem';
        card.appendChild(note);
      }

      var children = visible.filter(function (team) { return team.parent_id === root.id; });
      children.forEach(function (child) {
        var row = el('div', 'ws-team-sub');
        var childTitle = el('div', 'ws-team-title');
        childTitle.appendChild(el('strong', '', child.name));
        if (!child.active) childTitle.appendChild(pill('Inactive', 'st-cancelled'));
        if (trim(child.description)) childTitle.appendChild(el('span', 'ws-panel-note', child.description));
        row.appendChild(childTitle);
        var childActions = el('div', 'ws-team-actions');
        if (state.isAdmin || memberIds[child.id]) {
          var childCount = state.members.filter(function (member) { return member.team_id === child.id; }).length;
          childActions.appendChild(el('span', 'ws-panel-note', childCount + ' member' + (childCount === 1 ? '' : 's')));
          childActions.appendChild(actionButton('Members', function () {
            showView('members');
            $('memberTeam').value = child.id;
            renderMembers();
          }, 'small'));
        }
        if (state.isAdmin) {
          childActions.appendChild(actionButton('Edit', function () { openTeamModal(child); }, 'small'));
          childActions.appendChild(actionButton('Delete', function () { deleteTeam(child); }, 'small danger'));
        }
        row.appendChild(childActions);
        card.appendChild(row);
      });
      if (state.isAdmin && !children.length) {
        var hint = el('div', 'ws-team-sub');
        hint.appendChild(el('span', 'ws-panel-note', 'No sub-teams yet. Use “Add sub-team” to create teams inside this division.'));
        card.appendChild(hint);
      }
      box.appendChild(card);
    });
  }

  function renderMembers() {
    var body = $('memberList');
    if (!body) return;
    clear(body);
    var teamId = $('memberTeam').value;
    var members = state.members.filter(function (member) { return !teamId || member.team_id === teamId; });
    members.sort(function (a, b) {
      var aTeam = teamLabel(a.team_id), bTeam = teamLabel(b.team_id);
      if (aTeam !== bTeam) return aTeam.localeCompare(bTeam);
      return memberLabel(a).localeCompare(memberLabel(b));
    });
    $('memberCount').textContent = members.length ? 'Showing ' + members.length + ' member' + (members.length === 1 ? '' : 's') + '.' : '';
    if (!members.length) {
      var row = el('tr');
      var cell = el('td', '', state.isAdmin ? 'No members yet. Use “Add Member” to add an account.' : 'No teammates to show yet.');
      cell.colSpan = 6;
      cell.style.textAlign = 'center';
      cell.style.padding = '1.4rem';
      row.appendChild(cell);
      body.appendChild(row);
      return;
    }
    members.forEach(function (member) {
      var row = el('tr');
      row.appendChild(el('td', '', memberLabel(member)));
      var emailCell = el('td');
      if (member.email) {
        var link = el('a', 'ws-link', member.email);
        link.href = 'mailto:' + member.email;
        emailCell.appendChild(link);
      } else {
        emailCell.textContent = '—';
      }
      row.appendChild(emailCell);
      row.appendChild(el('td', '', teamLabel(member.team_id)));
      row.appendChild(el('td', '', member.role === 'lead' ? 'Team lead' : 'Member'));
      row.appendChild(el('td', '', fmtDate(member.created_at)));
      var actions = el('td');
      if (state.isAdmin) {
        actions.appendChild(actionButton('Remove', function () { removeMember(member); }, 'small danger'));
      }
      row.appendChild(actions);
      body.appendChild(row);
    });
  }

  /* ------------------------------------------------------------------ task UI */
  function defaultTaskTypeForTeam(teamId) {
    var team = teamById(teamId);
    if (!team) return 'general';
    if (team.slug === 'ebay-product-hunting' || /product.?hunting/i.test(team.name)) return 'product_hunting';
    if (/listing/i.test(team.name)) return 'listing';
    if (/management/i.test(team.name)) return 'management';
    return 'general';
  }

  function refreshAssignees(teamId, selected) {
    var select = $('taskAssignee');
    clear(select);
    select.appendChild(option('', 'Unassigned'));
    state.members.filter(function (member) { return member.team_id === teamId; }).forEach(function (member) {
      select.appendChild(option(member.user_id, memberLabel(member) + (member.role === 'lead' ? ' (lead)' : '')));
    });
    if (selected) {
      for (var i = 0; i < select.options.length; i++) if (select.options[i].value === selected) select.value = selected;
    }
  }

  function openTaskModal(task, presetTeamId) {
    state.editingTask = task || null;
    $('taskModalTitle').textContent = task ? 'Edit task' : 'New task';
    $('taskId').value = task ? task.id : '';
    $('taskTitle').value = task ? task.title : '';
    fillSelect($('taskTeamSel'), state.teams, false);
    var teamId = task ? task.team_id : (presetTeamId || defaultTeamId());
    $('taskTeamSel').value = teamId;
    $('taskType').value = task ? task.task_type : defaultTaskTypeForTeam(teamId);
    $('taskPriority').value = task ? task.priority : 'normal';
    $('taskDue').value = task && task.due_date ? String(task.due_date).slice(0, 10) : '';
    $('taskStatusSel').value = task ? task.status : 'todo';
    $('taskInstructions').value = task && task.instructions ? task.instructions : '';
    refreshAssignees(teamId, task ? task.assigned_to : '');
    $('taskStatusMsg').textContent = '';
    $('taskSave').disabled = false;
    $('taskSave').textContent = task ? 'Save changes' : 'Create task';
    $('taskDelete').hidden = !task;
    $('taskTransferInfo').hidden = true;
    if (task && task.details && Array.isArray(task.details.products) && task.details.products.length) {
      fillInfo($('taskTransferInfo'), 'Transferred product data:', task.details.products.length + ' product' + (task.details.products.length === 1 ? '' : 's') + ' attached from a previous report. The team member will see these products when submitting.');
    }
    taskModal.show();
  }

  $('taskTeamSel').addEventListener('change', function () {
    refreshAssignees($('taskTeamSel').value, $('taskAssignee').value);
    if (!$('taskId').value) $('taskType').value = defaultTaskTypeForTeam($('taskTeamSel').value);
  });

  function saveTask() {
    var title = trim($('taskTitle').value);
    var teamId = $('taskTeamSel').value;
    var status = $('taskStatusSel').value;
    var message = $('taskStatusMsg');
    if (!title) { message.textContent = 'Add a task title.'; $('taskTitle').focus(); return; }
    if (!teamId) { message.textContent = 'Choose a team.'; return; }
    var payload = {
      team_id: teamId,
      title: title,
      task_type: $('taskType').value,
      status: status,
      priority: $('taskPriority').value,
      due_date: $('taskDue').value || null,
      assigned_to: $('taskAssignee').value || null,
      instructions: trim($('taskInstructions').value) || null
    };
    var id = $('taskId').value;
    message.textContent = 'Saving...';
    $('taskSave').disabled = true;
    var query;
    if (id) {
      query = sb.from('workspace_tasks').update(payload).eq('id', id);
    } else {
      payload.created_by = state.me.id;
      query = sb.from('workspace_tasks').insert(payload);
    }
    query.then(function (result) {
      $('taskSave').disabled = false;
      if (result.error) { message.textContent = 'Could not save: ' + result.error.message; return; }
      taskModal.hide();
      toast(id ? 'Task updated.' : 'Task created.');
      loadAll();
    }, function () {
      $('taskSave').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }

  $('taskSave').addEventListener('click', saveTask);
  $('taskForm').addEventListener('submit', function (event) { event.preventDefault(); saveTask(); });

  $('taskDelete').addEventListener('click', function () {
    var task = state.editingTask;
    if (!task) return;
    if (!confirm('Delete “' + task.title + '”? Its reports will also be deleted. This cannot be undone.')) return;
    sb.from('workspace_tasks').delete().eq('id', task.id).then(function (result) {
      if (result.error) { $('taskStatusMsg').textContent = 'Could not delete: ' + result.error.message; return; }
      taskModal.hide();
      toast('Task deleted.');
      loadAll();
    });
  });

  /* ---------------------------------------------------------------- submit UI */
  function needsProducts(task) {
    return task.task_type === 'product_hunting' || task.task_type === 'listing' ||
      (task.details && Array.isArray(task.details.products) && task.details.products.length > 0);
  }

  function productField(labelText, input, full) {
    var label = el('label', full ? 'full' : '');
    label.appendChild(el('span', '', labelText));
    label.appendChild(input);
    return label;
  }

  function addProductRow(data) {
    data = data || {};
    var row = el('div', 'ws-product-row');
    var head = el('div', 'ws-product-row-head');
    head.appendChild(el('span', '', 'Product'));
    var remove = actionButton('Remove', function () { row.remove(); }, 'small danger');
    head.appendChild(remove);
    row.appendChild(head);

    var grid = el('div', 'ws-product-grid');
    var title = document.createElement('input');
    title.type = 'text'; title.maxLength = 200; title.placeholder = 'Product title'; title.setAttribute('data-field', 'title');
    title.value = data.title != null ? String(data.title) : '';
    grid.appendChild(productField('Product title *', title, true));

    var url = document.createElement('input');
    url.type = 'url'; url.placeholder = 'https://...'; url.setAttribute('data-field', 'url');
    url.value = data.url != null ? String(data.url) : '';
    grid.appendChild(productField('Product URL', url, true));

    var source = document.createElement('input');
    source.type = 'text'; source.maxLength = 120; source.placeholder = 'Marketplace or website'; source.setAttribute('data-field', 'source');
    source.value = data.source != null ? String(data.source) : '';
    grid.appendChild(productField('Source', source));

    var supplier = document.createElement('input');
    supplier.type = 'text'; supplier.maxLength = 120; supplier.placeholder = 'Supplier name'; supplier.setAttribute('data-field', 'supplier');
    supplier.value = data.supplier != null ? String(data.supplier) : '';
    grid.appendChild(productField('Supplier', supplier));

    var cost = document.createElement('input');
    cost.type = 'number'; cost.min = '0'; cost.step = '0.01'; cost.placeholder = '0.00'; cost.setAttribute('data-field', 'cost');
    cost.value = data.cost != null ? String(data.cost) : '';
    grid.appendChild(productField('Cost / buy price', cost));

    var sale = document.createElement('input');
    sale.type = 'number'; sale.min = '0'; sale.step = '0.01'; sale.placeholder = '0.00'; sale.setAttribute('data-field', 'sale');
    sale.value = data.sale != null ? String(data.sale) : '';
    grid.appendChild(productField('Target / sale price', sale));

    var currency = document.createElement('select');
    currency.setAttribute('data-field', 'currency');
    CURRENCIES.forEach(function (code) { currency.appendChild(option(code, code)); });
    currency.value = data.currency && CURRENCIES.indexOf(data.currency) > -1 ? data.currency : 'USD';
    grid.appendChild(productField('Currency', currency));

    var quantity = document.createElement('input');
    quantity.type = 'number'; quantity.min = '0'; quantity.step = '1'; quantity.placeholder = '0'; quantity.setAttribute('data-field', 'quantity');
    quantity.value = data.quantity != null ? String(data.quantity) : '';
    grid.appendChild(productField('Quantity / MOQ', quantity));

    var category = document.createElement('input');
    category.type = 'text'; category.maxLength = 120; category.placeholder = 'Category or niche'; category.setAttribute('data-field', 'category');
    category.value = data.category != null ? String(data.category) : '';
    grid.appendChild(productField('Category', category));

    var notes = document.createElement('textarea');
    notes.rows = 2; notes.maxLength = 1000; notes.placeholder = 'Supplier notes, shipping, competition, anything useful'; notes.setAttribute('data-field', 'notes');
    notes.value = data.notes != null ? String(data.notes) : '';
    grid.appendChild(productField('Notes', notes, true));

    row.appendChild(grid);
    $('productRows').appendChild(row);
  }

  function fieldValue(row, name) {
    var node = row.querySelector('[data-field="' + name + '"]');
    return node ? trim(node.value) : '';
  }
  function numberOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    var cleaned = String(value).replace(/[^0-9.\-]/g, '');
    if (cleaned === '' || cleaned === '-' || cleaned === '.') return NaN;
    var number = Number(cleaned);
    return isFinite(number) ? number : NaN;
  }
  function collectProducts() {
    var rows = Array.prototype.slice.call($('productRows').children);
    var products = [];
    var error = '';
    rows.forEach(function (row, index) {
      var title = fieldValue(row, 'title');
      var url = fieldValue(row, 'url');
      var source = fieldValue(row, 'source');
      var supplier = fieldValue(row, 'supplier');
      var cost = fieldValue(row, 'cost');
      var sale = fieldValue(row, 'sale');
      var quantity = fieldValue(row, 'quantity');
      var category = fieldValue(row, 'category');
      var notes = fieldValue(row, 'notes');
      var currency = fieldValue(row, 'currency') || 'USD';
      var blank = !title && !url && !source && !supplier && !cost && !sale && !quantity && !category && !notes;
      if (blank) return;
      if (!title) { if (!error) error = 'Add a product title for product ' + (index + 1) + '.'; return; }
      if (url && !safeHttpUrl(url)) { if (!error) error = 'Product ' + (index + 1) + ' URL must start with http:// or https://.'; return; }
      var costNumber = numberOrNull(cost);
      var saleNumber = numberOrNull(sale);
      var quantityNumber = numberOrNull(quantity);
      if (isNaN(costNumber)) { if (!error) error = 'Product ' + (index + 1) + ' cost must be a number.'; return; }
      if (isNaN(saleNumber)) { if (!error) error = 'Product ' + (index + 1) + ' sale price must be a number.'; return; }
      if (isNaN(quantityNumber)) { if (!error) error = 'Product ' + (index + 1) + ' quantity must be a number.'; return; }
      if (costNumber !== null && costNumber < 0) { if (!error) error = 'Product ' + (index + 1) + ' cost cannot be negative.'; return; }
      if (saleNumber !== null && saleNumber < 0) { if (!error) error = 'Product ' + (index + 1) + ' sale price cannot be negative.'; return; }
      if (quantityNumber !== null && quantityNumber < 0) { if (!error) error = 'Product ' + (index + 1) + ' quantity cannot be negative.'; return; }
      products.push({
        title: title, url: url, source: source, supplier: supplier,
        cost: costNumber, sale: saleNumber, currency: currency,
        quantity: quantityNumber !== null ? Math.round(quantityNumber) : null,
        category: category, notes: notes
      });
    });
    return { products: products, error: error };
  }

  function openSubmitModal(taskId, report) {
    var task = taskById(taskId);
    if (!task) return;
    if (!state.isAdmin && task.assigned_to !== state.me.id) { toast('This task is not assigned to you.'); return; }
    if (task.status === 'approved' || task.status === 'cancelled') { toast('This task is closed.'); return; }

    state.submitTaskId = task.id;
    $('submitModalTitle').textContent = report ? 'Revise report' : 'Submit report';
    $('submitMeta').textContent = teamLabel(task.team_id) + ' · ' + (TYPE_LABELS[task.task_type] || task.task_type) + (task.due_date ? ' · Due ' + fmtDate(task.due_date) : '') + ' · ' + (TASK_STATUS[task.status] || task.status);
    if (trim(task.instructions)) {
      fillInfo($('submitInstructions'), 'Instructions:', task.instructions);
    } else {
      $('submitInstructions').hidden = true;
    }
    var taskProducts = task.details && Array.isArray(task.details.products) ? task.details.products : [];
    if (taskProducts.length) {
      fillInfo($('submitTransferInfo'), 'Transferred products:', taskProducts.length + ' product' + (taskProducts.length === 1 ? '' : 's') + ' came with this task. Update the listing links and details as needed, then submit.');
    } else {
      $('submitTransferInfo').hidden = true;
    }

    var showProducts = needsProducts(task);
    $('productSection').hidden = !showProducts;
    clear($('productRows'));
    if (showProducts) {
      var sourceProducts = report ? productsOf(report) : taskProducts;
      if (sourceProducts.length) sourceProducts.forEach(function (product) { addProductRow(product); });
      else addProductRow();
    }
    $('submitSummary').value = report && report.summary ? report.summary : '';
    $('submitStatusMsg').textContent = '';
    $('submitSave').disabled = false;
    $('submitSave').textContent = report ? 'Submit revised report' : 'Submit report';
    submitModal.show();
  }

  $('addProductBtn').addEventListener('click', function () { addProductRow(); });

  function submitReport() {
    var task = taskById(state.submitTaskId);
    if (!task) return;
    var message = $('submitStatusMsg');
    var summary = trim($('submitSummary').value);
    var data = {};
    if (needsProducts(task)) {
      var collected = collectProducts();
      if (collected.error) { message.textContent = collected.error; return; }
      if (!collected.products.length) { message.textContent = 'Add at least one product before submitting.'; return; }
      data.products = collected.products;
    }
    if (!needsProducts(task) && !summary) { message.textContent = 'Add a summary before submitting.'; return; }
    $('submitSave').disabled = true;
    message.textContent = 'Submitting...';
    sb.rpc('workspace_submit_report', { p_task_id: task.id, p_summary: summary, p_data: data }).then(function (result) {
      $('submitSave').disabled = false;
      if (result.error) { message.textContent = 'Could not submit: ' + result.error.message; return; }
      submitModal.hide();
      toast('Report submitted for review.');
      loadAll();
    }, function () {
      $('submitSave').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }
  $('submitSave').addEventListener('click', submitReport);

  /* ---------------------------------------------------------------- report UI */
  function renderProductTable(report) {
    var body = $('reportProducts');
    clear(body);
    var products = productsOf(report);
    $('reportProductsWrap').hidden = !products.length;
    $('reportProductCount').textContent = products.length ? products.length + ' product' + (products.length === 1 ? '' : 's') : '';
    products.forEach(function (product, index) {
      var row = el('tr');
      row.appendChild(el('td', '', String(index + 1)));
      var productCell = el('td');
      productCell.appendChild(el('strong', '', trim(product.title) || 'Untitled product'));
      var url = safeHttpUrl(product.url);
      if (url) {
        var link = el('a', 'url ws-link', product.url);
        link.href = url;
        link.title = product.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        productCell.appendChild(link);
      }
      row.appendChild(productCell);
      var sourceCell = el('td');
      sourceCell.appendChild(el('span', '', trim(product.source) || '—'));
      if (trim(product.supplier)) {
        sourceCell.appendChild(document.createElement('br'));
        sourceCell.appendChild(el('span', 'url', product.supplier));
      }
      row.appendChild(sourceCell);
      row.appendChild(el('td', 'money', money(product.cost, product.currency)));
      row.appendChild(el('td', 'money', money(product.sale, product.currency)));
      row.appendChild(el('td', '', product.quantity == null || product.quantity === '' ? '—' : String(product.quantity)));
      row.appendChild(el('td', '', trim(product.category) || '—'));
      row.appendChild(el('td', '', trim(product.notes) || '—'));
      body.appendChild(row);
    });
  }

  function openReportModal(reportId) {
    var report = reportById(reportId);
    if (!report) return;
    var task = taskForReport(report);
    state.reviewReportId = report.id;
    $('reportModalTitle').textContent = reportTitle(report);
    $('reportMeta').textContent = teamLabel(report.team_id) + ' · ' + (TYPE_LABELS[typeOfReport(report)] || 'Report') + ' · ' + memberName(report.author_id) + ' · ' + fmtDateTime(report.created_at) + ' · ' + (REPORT_STATUS[report.status] || report.status);
    $('reportSummary').textContent = trim(report.summary) || 'No summary provided.';
    renderProductTable(report);

    var note = $('reportReviewNote');
    if (report.reviewed_at || trim(report.review_notes)) {
      fillInfo(note, REPORT_STATUS[report.status] || 'Reviewed', (report.reviewed_at ? 'Reviewed ' + fmtDateTime(report.reviewed_at) + '. ' : '') + (trim(report.review_notes) ? 'Notes: ' + report.review_notes : 'No notes were added.'));
    } else {
      note.hidden = true;
    }

    if (task && task.source_task_id) {
      var sourceTask = taskById(task.source_task_id);
      fillInfo($('reportTransferNote'), 'Linked task:', 'This task was created by transferring product data' + (sourceTask ? ' from “' + sourceTask.title + '”' : '') + '.');
    } else {
      $('reportTransferNote').hidden = true;
    }

    $('reportReview').hidden = !state.isAdmin;
    $('reviewNotes').value = report.review_notes || '';
    $('reviewApprove').disabled = false;
    $('reviewChanges').disabled = false;
    $('reportStatusMsg').textContent = '';
    $('reportExport').disabled = false;
    $('reportTransfer').hidden = !state.isAdmin || !productsOf(report).length;
    $('reportTaskBtn').hidden = !state.isAdmin || !task;

    var canRevise = !state.isAdmin && task && task.assigned_to === state.me.id &&
      task.status !== 'approved' && task.status !== 'cancelled';
    $('reportRevise').hidden = !canRevise;
    $('reportRevise').onclick = canRevise ? function () {
      reportModal.hide();
      openSubmitModal(task.id, report);
    } : null;

    $('reportTaskBtn').onclick = function () {
      if (!task) return;
      reportModal.hide();
      openTaskModal(task);
    };
    $('reportExport').onclick = function () { exportReports([report]); };
    $('reportTransfer').onclick = function () { openTransferModal(report.id); };

    reportModal.show();
  }

  function reviewReport(status) {
    var report = reportById(state.reviewReportId);
    if (!report) return;
    var notes = trim($('reviewNotes').value);
    if (status === 'changes_requested' && !notes && !confirm('Send this report back without review notes?')) return;
    var message = $('reportStatusMsg');
    $('reviewApprove').disabled = true;
    $('reviewChanges').disabled = true;
    message.textContent = 'Saving review...';
    sb.rpc('workspace_review_report', { p_report_id: report.id, p_status: status, p_notes: notes }).then(function (result) {
      $('reviewApprove').disabled = false;
      $('reviewChanges').disabled = false;
      if (result.error) { message.textContent = 'Could not save: ' + result.error.message; return; }
      reportModal.hide();
      toast(status === 'approved' ? 'Report approved.' : 'Report sent back for changes.');
      loadAll();
    }, function () {
      $('reviewApprove').disabled = false;
      $('reviewChanges').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }
  $('reviewApprove').addEventListener('click', function () { reviewReport('approved'); });
  $('reviewChanges').addEventListener('click', function () { reviewReport('changes_requested'); });

  /* ------------------------------------------------------------------ transfer */
  function openTransferModal(reportId) {
    var report = reportById(reportId);
    if (!report) return;
    state.transferReportId = report.id;
    var products = productsOf(report);
    fillSelect($('transferTarget'), state.teams.filter(function (team) { return team.active; }), false);
    var preferred = null;
    state.teams.forEach(function (team) { if (team.slug === 'ebay-listing' && team.active) preferred = team.id; });
    if (!preferred) {
      state.teams.forEach(function (team) { if (!preferred && team.active && /listing/i.test(team.name)) preferred = team.id; });
    }
    if (preferred) $('transferTarget').value = preferred;
    var firstTitle = products.length && trim(products[0].title) ? products[0].title : '';
    $('transferTitle').value = firstTitle ? 'Listing: ' + firstTitle : 'Listing: ' + reportTitle(report);
    $('transferInstructions').value = 'Product data transferred from ' + teamLabel(report.team_id) + '. Add or update the listings using the attached products, then submit this task with the listing links.';
    fillInfo($('transferInfo'), products.length + ' product' + (products.length === 1 ? '' : 's') + ' from this report:', 'They will be attached to the new task for the receiving team.');
    $('transferStatusMsg').textContent = '';
    $('transferSave').disabled = false;
    transferModal.show();
  }

  function transferReport() {
    var report = reportById(state.transferReportId);
    if (!report) return;
    var target = $('transferTarget').value;
    var title = trim($('transferTitle').value);
    var message = $('transferStatusMsg');
    if (!target) { message.textContent = 'Choose a receiving team.'; return; }
    if (!title) { message.textContent = 'Add a title for the new task.'; $('transferTitle').focus(); return; }
    $('transferSave').disabled = true;
    message.textContent = 'Creating linked task...';
    sb.rpc('workspace_transfer_report', {
      p_report_id: report.id,
      p_target_team_id: target,
      p_title: title,
      p_instructions: trim($('transferInstructions').value)
    }).then(function (result) {
      $('transferSave').disabled = false;
      if (result.error) { message.textContent = 'Could not transfer: ' + result.error.message; return; }
      transferModal.hide();
      reportModal.hide();
      toast('Linked task created for ' + teamLabel(target) + '. Assign it to a team member.');
      loadAll().then(function () {
        showView('tasks');
        $('taskTeam').value = target;
        $('taskStatus').value = 'todo';
        renderTaskList();
      });
    }, function () {
      $('transferSave').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }
  $('transferSave').addEventListener('click', transferReport);
  $('transferForm').addEventListener('submit', function (event) { event.preventDefault(); transferReport(); });

  /* -------------------------------------------------------------------- export */
  function productMatrix(reports) {
    var rows = [];
    reports.forEach(function (report) {
      var products = productsOf(report);
      products.forEach(function (product) {
        var cost = numberOrNull(product.cost);
        var sale = numberOrNull(product.sale);
        if (isNaN(cost)) cost = null;
        if (isNaN(sale)) sale = null;
        var profit = cost !== null && sale !== null ? sale - cost : null;
        var margin = profit !== null && sale ? (profit / sale) * 100 : null;
        rows.push([
          reportTitle(report), teamLabel(report.team_id), TYPE_LABELS[typeOfReport(report)] || 'Report',
          memberName(report.author_id), fmtDateTime(report.created_at), REPORT_STATUS[report.status] || report.status,
          trim(product.title) || '', trim(product.url) || '', trim(product.source) || '', trim(product.supplier) || '',
          cost === null ? '' : cost, sale === null ? '' : sale, trim(product.currency) || '',
          product.quantity == null || product.quantity === '' ? '' : product.quantity,
          profit === null ? '' : profit, margin === null ? '' : margin,
          trim(product.category) || '', trim(product.notes) || ''
        ]);
      });
    });
    return rows;
  }

  function reportMatrix(reports) {
    return reports.map(function (report) {
      var products = productsOf(report);
      return [
        reportTitle(report), teamLabel(report.team_id), TYPE_LABELS[typeOfReport(report)] || 'Report',
        memberName(report.author_id), fmtDateTime(report.created_at), REPORT_STATUS[report.status] || report.status,
        String(products.length), trim(report.summary) || '', trim(report.review_notes) || ''
      ];
    });
  }

  function download(bytes, filename) {
    var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function exportReports(reports) {
    if (!reports || !reports.length) { toast('There are no reports to export.', true); return; }
    if (!window.EGSXlsx) { toast('The Excel export script did not load.', true); return; }
    var products = productMatrix(reports);
    var sheets = [];
    if (products.length) {
      sheets.push({
        name: 'Product Hunting',
        headers: ['Report', 'Team', 'Report type', 'Submitted by', 'Submitted', 'Report status', 'Product title', 'Product URL', 'Source', 'Supplier', 'Cost', 'Sale', 'Currency', 'Qty', 'Profit', 'Margin %', 'Category', 'Notes'],
        widths: [26, 22, 16, 20, 20, 16, 30, 34, 18, 18, 12, 12, 10, 8, 12, 10, 16, 34],
        rows: products
      });
    }
    sheets.push({
      name: 'Reports',
      headers: ['Report', 'Team', 'Report type', 'Submitted by', 'Submitted', 'Status', 'Products', 'Summary', 'Review notes'],
      widths: [30, 24, 16, 22, 22, 18, 10, 50, 40],
      rows: reportMatrix(reports)
    });
    var stamp = new Date().toISOString().slice(0, 10);
    var label = reports.length === 1 ? slugify(reportTitle(reports[0])) || 'report' : 'team-reports';
    download(window.EGSXlsx.build(sheets), 'egs-' + label + '-' + stamp + '.xlsx');
    toast('Excel file downloaded.');
  }

  $('reportExportBtn').addEventListener('click', function () { exportReports(filteredReports()); });

  /* ---------------------------------------------------------------------- teams */
  function syncTeamDivision() {
    var parent = teamById($('teamParent').value);
    if (parent) {
      $('teamDivision').value = parent.division;
      $('teamDivision').disabled = true;
    } else {
      $('teamDivision').disabled = false;
    }
  }

  function uniqueSlug(name, parentId) {
    var parent = teamById(parentId);
    var base = slugify(name) || 'team';
    var prefix = parent ? parent.slug + '-' : '';
    var candidate = (prefix + base).slice(0, 70);
    var taken = state.teams.map(function (team) { return team.slug; });
    if (taken.indexOf(candidate) === -1) return candidate;
    var counter = 2;
    while (taken.indexOf(candidate + '-' + counter) > -1) counter++;
    return candidate + '-' + counter;
  }

  function openTeamModal(team, parentId) {
    state.editingTeam = team || null;
    $('teamModalTitle').textContent = team ? 'Edit team' : 'New team';
    $('teamId').value = team ? team.id : '';
    $('teamName').value = team ? team.name : '';
    fillSelect($('teamParent'), state.teams.filter(function (item) { return !item.parent_id; }), true, 'Top-level division');
    $('teamParent').value = team ? (team.parent_id || '') : (parentId || '');
    $('teamParent').disabled = !!team;
    $('teamDivision').value = team ? team.division : 'ebay';
    $('teamSort').value = team ? String(team.sort_order) : '100';
    $('teamDescription').value = team && team.description ? team.description : '';
    $('teamActive').checked = team ? !!team.active : true;
    $('teamStatusMsg').textContent = '';
    $('teamSave').disabled = false;
    $('teamSave').textContent = team ? 'Save changes' : 'Create team';
    $('teamDelete').hidden = !team;
    syncTeamDivision();
    teamModal.show();
  }
  $('teamParent').addEventListener('change', syncTeamDivision);

  function saveTeam() {
    var name = trim($('teamName').value);
    var parentId = $('teamParent').value || null;
    var message = $('teamStatusMsg');
    if (!name) { message.textContent = 'Add a team name.'; $('teamName').focus(); return; }
    var parent = parentId ? teamById(parentId) : null;
    var division = parent ? parent.division : $('teamDivision').value;
    var sort = parseInt($('teamSort').value, 10);
    if (!isFinite(sort) || sort < 0) sort = 100;
    var payload = {
      name: name,
      description: trim($('teamDescription').value) || null,
      sort_order: sort,
      active: $('teamActive').checked
    };
    var id = $('teamId').value;
    if (id) {
      if (!parentId) payload.division = division;
      payload.slug = state.editingTeam ? state.editingTeam.slug : uniqueSlug(name, parentId);
    } else {
      payload.division = division;
      payload.parent_id = parentId;
      payload.slug = uniqueSlug(name, parentId);
    }
    message.textContent = 'Saving...';
    $('teamSave').disabled = true;
    var query = id
      ? sb.from('teams').update(payload).eq('id', id)
      : sb.from('teams').insert(payload);
    query.then(function (result) {
      $('teamSave').disabled = false;
      if (result.error) {
        message.textContent = /duplicate|unique/i.test(result.error.message)
          ? 'A team with that name already exists in this division.'
          : 'Could not save: ' + result.error.message;
        return;
      }
      teamModal.hide();
      toast(id ? 'Team updated.' : 'Team created.');
      loadAll();
    }, function () {
      $('teamSave').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }
  $('teamSave').addEventListener('click', saveTeam);
  $('teamForm').addEventListener('submit', function (event) { event.preventDefault(); saveTeam(); });

  function deleteTeam(team) {
    if (!team) return;
    var children = state.teams.filter(function (item) { return item.parent_id === team.id; }).length;
    var warning = 'Delete “' + team.name + '”?' + (children ? ' Its ' + children + ' sub-team(s),' : '') + ' all tasks and reports inside it will also be deleted. This cannot be undone.';
    if (!confirm(warning)) return;
    sb.from('teams').delete().eq('id', team.id).then(function (result) {
      if (result.error) { toast('Could not delete team: ' + result.error.message, true); return; }
      teamModal.hide();
      toast('Team deleted.');
      loadAll();
    });
  }
  $('teamDelete').addEventListener('click', function () { deleteTeam(state.editingTeam); });

  /* -------------------------------------------------------------------- members */
  function fillUserSelect() {
    var select = $('memberUser');
    clear(select);
    if (!state.usersLoaded) {
      select.appendChild(option('', 'Loading accounts...'));
      return;
    }
    if (!state.users.length) {
      select.appendChild(option('', 'No accounts found'));
      return;
    }
    select.appendChild(option('', 'Choose an account'));
    state.users.forEach(function (user) {
      select.appendChild(option(user.id, (trim(user.full_name) ? user.full_name + ' — ' : '') + (user.email || user.id)));
    });
  }

  function loadUsers() {
    if (state.usersLoaded) { fillUserSelect(); return; }
    fillUserSelect();
    sb.rpc('workspace_users').then(function (result) {
      if (result.error) {
        state.usersLoaded = true;
        state.users = [];
        fillUserSelect();
        $('memberStatusMsg').textContent = 'Could not load accounts: ' + result.error.message;
        return;
      }
      state.users = result.data || [];
      state.usersLoaded = true;
      fillUserSelect();
    });
  }

  function openMemberModal() {
    fillSelect($('memberTeamSel'), state.teams, false);
    var preferred = $('memberTeam').value || defaultTeamId();
    if (preferred) $('memberTeamSel').value = preferred;
    $('memberRole').value = 'member';
    $('memberStatusMsg').textContent = '';
    $('memberSave').disabled = false;
    loadUsers();
    memberModal.show();
  }

  function saveMember() {
    var teamId = $('memberTeamSel').value;
    var userId = $('memberUser').value;
    var role = $('memberRole').value;
    var message = $('memberStatusMsg');
    if (!teamId) { message.textContent = 'Choose a team.'; return; }
    if (!userId) { message.textContent = 'Choose an account.'; return; }
    $('memberSave').disabled = true;
    message.textContent = 'Adding...';
    sb.from('team_members').insert({
      team_id: teamId,
      user_id: userId,
      role: role,
      added_by: state.me.id
    }).then(function (result) {
      $('memberSave').disabled = false;
      if (result.error) {
        message.textContent = /duplicate|unique/i.test(result.error.message)
          ? 'That account is already in this team.'
          : 'Could not add member: ' + result.error.message;
        return;
      }
      memberModal.hide();
      toast('Team member added.');
      loadAll();
    }, function () {
      $('memberSave').disabled = false;
      message.textContent = 'Network problem. Please try again.';
    });
  }
  $('memberSave').addEventListener('click', saveMember);
  $('memberForm').addEventListener('submit', function (event) { event.preventDefault(); saveMember(); });

  function removeMember(member) {
    if (!member) return;
    if (!confirm('Remove ' + memberLabel(member) + ' from ' + teamLabel(member.team_id) + '?')) return;
    sb.from('team_members').delete().eq('team_id', member.team_id).eq('user_id', member.user_id).then(function (result) {
      if (result.error) { toast('Could not remove member: ' + result.error.message, true); return; }
      toast('Team member removed.');
      loadAll();
    });
  }

  /* ------------------------------------------------------------------ views/UI */
  function showView(name) {
    if (['overview', 'tasks', 'reports', 'teams', 'members'].indexOf(name) === -1) name = 'overview';
    state.view = name;
    ['overview', 'tasks', 'reports', 'teams', 'members'].forEach(function (view) {
      var section = $('view' + view.charAt(0).toUpperCase() + view.slice(1));
      if (section) section.hidden = view !== name;
    });
    document.querySelectorAll('.ws-nav-btn').forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-view') === name);
    });
    try { history.replaceState(null, '', '#' + name); } catch (error) { /* no-op */ }
    if (name === 'tasks') renderTaskList();
    if (name === 'reports') renderReportList();
    if (name === 'members') renderMembers();
  }

  document.querySelectorAll('[data-view]').forEach(function (button) {
    button.addEventListener('click', function () { showView(button.getAttribute('data-view')); });
  });

  ['taskSearch', 'taskTeam', 'taskStatus'].forEach(function (id) {
    $(id).addEventListener(id === 'taskSearch' ? 'input' : 'change', renderTaskList);
  });
  ['reportTeam', 'reportType', 'reportStatus'].forEach(function (id) {
    $(id).addEventListener('change', renderReportList);
  });
  $('memberTeam').addEventListener('change', renderMembers);
  $('wsRefresh').addEventListener('click', loadAll);
  $('taskRefresh').addEventListener('click', loadAll);
  $('reportRefresh').addEventListener('click', loadAll);
  $('memberRefresh').addEventListener('click', loadAll);
  $('taskNewBtn').addEventListener('click', function () { openTaskModal(null); });
  $('teamNewBtn').addEventListener('click', function () { openTeamModal(null); });
  $('memberAddBtn').addEventListener('click', openMemberModal);

  /* --------------------------------------------------------------------- theme */
  function applyTheme(theme, save) {
    var light = theme === 'light';
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
    var button = $('wsTheme');
    if (button) {
      button.textContent = light ? 'Night view' : 'Day view';
      button.setAttribute('aria-pressed', String(light));
      button.setAttribute('aria-label', light ? 'Switch to night view' : 'Switch to day view');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#e4e8ef' : '#0b1220');
    if (!save) return;
    try { localStorage.setItem('egs-theme', light ? 'light' : 'dark'); } catch (error) { /* no-op */ }
    try {
      document.cookie = 'egs-theme=' + (light ? 'light' : 'dark') + ';path=/;max-age=31536000;SameSite=Lax' + (window.location.protocol === 'https:' ? ';Secure' : '');
    } catch (error) { /* no-op */ }
  }
  applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);
  $('wsTheme').addEventListener('click', function () {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light', true);
  });

  /* ---------------------------------------------------------------------- init */
  var initialView = String(window.location.hash || '').replace('#', '');
  showView(initialView || 'overview');
  sb.auth.getSession().then(function (result) {
    if (result.data && result.data.session && result.data.session.user) {
      enter(result.data.session.user).catch(function () {
        toast('Could not load the workspace. Check your connection and refresh.', true);
      });
    } else {
      showAuth();
    }
  }, function () { showAuth(); });
})();
