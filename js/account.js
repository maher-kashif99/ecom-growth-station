/* Ecom Growth Station - customer accounts (Supabase Auth + RLS) */
(function () {
  'use strict';
  var CFG = window.EGS_CONFIG || {};
  function $(id) { return document.getElementById(id); }

  var views = ['authView', 'accountView', 'recoveryView'];
  function hideAll() {
    views.forEach(function (id) { var n = $(id); if (n) n.hidden = true; });
  }

  if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY || !window.supabase) {
    hideAll();
    $('notConfigured').hidden = false;
    return;
  }

  var sb = window.EGS_SB || window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  window.EGS_SB = sb;

  var TYPES = { hire: 'Hire us', contact: 'Contact', academy: 'Academy', join: 'Team application' };
  var STATUS_LABELS = { new: 'Received', contacted: 'In progress', closed: 'Closed' };
  var currentUser = null;
  var loadedUserId = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(d) {
    if (!d) return '-';
    return new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  }
  function status(node, message, kind) {
    if (!node) return;
    node.textContent = message || '';
    if (kind) node.setAttribute('data-state', kind);
    else node.removeAttribute('data-state');
  }
  function invalid(node, bad) {
    if (node) node.classList.toggle('is-invalid', !!bad);
  }
  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }
  function accountUrl() {
    return window.location.origin + window.location.pathname;
  }
  function initials(name, email) {
    var source = String(name || email || 'EG').trim();
    var parts = source.split(/\s+/);
    var a = parts[0] ? parts[0].charAt(0) : '';
    var b = parts.length > 1 ? parts[1].charAt(0) : '';
    return (a + b).toUpperCase() || 'EG';
  }
  function friendly(err) {
    var msg = (err && err.message) || 'Something went wrong. Please try again.';
    if (/invalid login credentials/i.test(msg)) return 'That email and password do not match.';
    if (/email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the confirmation link.';
    if (/user already registered|already been registered/i.test(msg)) return 'An account with this email already exists. Sign in instead.';
    if (/signups? not allowed|signup.*disabled|signups are disabled|email signups are disabled/i.test(msg)) return 'Account creation is not enabled on this site yet. Please email ' + (CFG.CONTACT_EMAIL || 'us') + ' and we can enable it.';
    if (/password should be at least|password is too short/i.test(msg)) return 'Use at least 8 characters for your password.';
    if (/rate limit|too many|after \d+ seconds/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.';
    if (/failed to fetch|network/i.test(msg)) return 'Network problem. Check your connection and try again.';
    if (/same password/i.test(msg)) return 'Choose a password different from your current one.';
    if (/session|jwt|not authenticated/i.test(msg)) return 'Your session has expired. Please sign in again.';
    return msg;
  }
  function show(view, shouldScroll) {
    hideAll();
    var target;
    if (view === 'account') { $('accountView').hidden = false; target = $('accountView'); }
    else if (view === 'recovery') { $('recoveryView').hidden = false; target = $('recoveryView'); }
    else { $('authView').hidden = false; target = $('authView'); }
    if (shouldScroll) {
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 100, behavior: 'smooth' });
    }
  }

  /* ---------- Signed-in dashboard ---------- */
  function enter(user) {
    if (!user) { show('auth'); return; }
    currentUser = user;
    show('account', true);

    var meta = user.user_metadata || {};
    var name = meta.full_name || '';
    $('accountName').textContent = name || 'Your account';
    $('accountEmail').textContent = user.email || '';
    $('accountAvatar').textContent = initials(name, user.email);
    $('accountSince').textContent = user.created_at
      ? 'Member since ' + new Date(user.created_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })
      : '';

    loadProfile(user);
    loadWorkspaceLink();
    if (loadedUserId !== user.id) {
      loadedUserId = user.id;
      loadEnquiries(user);
    }
  }

  function loadWorkspaceLink() {
    var link = $('workspaceLink');
    if (!link) return;
    link.hidden = true;
    sb.rpc('workspace_has_access').then(function (res) {
      if (!res.error && res.data === true) link.hidden = false;
    }, function () {});
  }

  function loadProfile(user) {
    sb.from('profiles').select('full_name, email, created_at').eq('id', user.id).maybeSingle().then(function (res) {
      if (res.error || !res.data) return; // the profile table may not be installed yet
      var p = res.data;
      if (p.full_name) {
        $('accountName').textContent = p.full_name;
        $('accountAvatar').textContent = initials(p.full_name, p.email || user.email);
      }
      if (p.email) $('accountEmail').textContent = p.email;
      if (p.created_at) {
        $('accountSince').textContent = 'Member since ' + new Date(p.created_at).toLocaleDateString('en-GB', { dateStyle: 'medium' });
      }
    }, function () {});
  }

  function loadEnquiries(user) {
    status($('enqStatus'), 'Loading your enquiries...');
    $('enqBody').textContent = '';
    sb.from('submissions')
      .select('id, created_at, form_type, service, message, status')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(function (res) {
        if (res.error) {
          status($('enqStatus'), 'Could not load your enquiries. If this is a new installation, run the latest supabase/schema.sql.', 'error');
          $('enqEmpty').hidden = true;
          $('enqTableWrap').hidden = true;
          return;
        }
        renderEnquiries(res.data || []);
      }, function () {
        status($('enqStatus'), 'Network problem while loading your enquiries. Please refresh.', 'error');
      });
  }

  function renderEnquiries(rows) {
    var body = $('enqBody');
    body.textContent = '';
    var open = 0, closed = 0;

    rows.forEach(function (r) {
      var state = STATUS_LABELS[r.status] ? r.status : 'new';
      if (state === 'closed') closed++; else open++;

      var tr = el('tr');
      tr.appendChild(el('td', '', fmt(r.created_at)));
      tr.appendChild(el('td', '', TYPES[r.form_type] || r.form_type || '-'));
      tr.appendChild(el('td', '', r.service || '-'));

      var msgCell = el('td', 'ac-msg', r.message || '-');
      if (r.message) msgCell.title = r.message;
      tr.appendChild(msgCell);

      var stCell = el('td');
      stCell.appendChild(el('span', 'pill ' + state, STATUS_LABELS[state]));
      tr.appendChild(stCell);
      body.appendChild(tr);
    });

    $('acTotal').textContent = rows.length;
    $('acOpen').textContent = open;
    $('acClosed').textContent = closed;

    if (rows.length) {
      status($('enqStatus'), 'Showing ' + rows.length + ' enqu' + (rows.length === 1 ? 'iry' : 'iries') + '.');
      $('enqEmpty').hidden = true;
      $('enqTableWrap').hidden = false;
    } else {
      status($('enqStatus'), '');
      $('enqEmpty').hidden = false;
      $('enqTableWrap').hidden = true;
    }
  }

  function signedOut() {
    currentUser = null;
    loadedUserId = null;
    $('enqBody').textContent = '';
    $('enqTableWrap').hidden = true;
    $('enqEmpty').hidden = true;
    $('acTotal').textContent = '0';
    $('acOpen').textContent = '0';
    $('acClosed').textContent = '0';
    show('auth', true);
  }

  /* ---------- Sign in ---------- */
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('loginEmail').value.trim();
    var pass = $('loginPass').value;
    var st = $('loginStatus');
    invalid($('loginEmail'), !validEmail(email));
    invalid($('loginPass'), !pass);
    if (!validEmail(email) || !pass) {
      status(st, 'Enter your email address and password.', 'error');
      return;
    }
    $('loginBtn').disabled = true;
    status(st, 'Signing in...');
    sb.auth.signInWithPassword({ email: email, password: pass }).then(function (res) {
      $('loginBtn').disabled = false;
      if (res.error) { status(st, friendly(res.error), 'error'); return; }
      $('loginPass').value = '';
      status(st, '');
      enter(res.data.user);
    }, function () {
      $('loginBtn').disabled = false;
      status(st, 'Network problem. Please try again.', 'error');
    });
  });

  /* ---------- Forgot password ---------- */
  $('forgotBtn').addEventListener('click', function () {
    var email = $('loginEmail').value.trim();
    var st = $('loginStatus');
    invalid($('loginEmail'), !validEmail(email));
    if (!validEmail(email)) {
      status(st, 'Enter your email address first, then choose "Forgot password?".', 'error');
      $('loginEmail').focus();
      return;
    }
    $('forgotBtn').disabled = true;
    status(st, 'Sending a reset link...');
    sb.auth.resetPasswordForEmail(email, { redirectTo: accountUrl() }).then(function (res) {
      $('forgotBtn').disabled = false;
      if (res.error) { status(st, friendly(res.error), 'error'); return; }
      status(st, 'If an account exists for that email, a password reset link is on its way.', 'success');
    }, function () {
      $('forgotBtn').disabled = false;
      status(st, 'Network problem. Please try again.', 'error');
    });
  });

  /* ---------- Create account ---------- */
  $('signupForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('signupName').value.trim().slice(0, 120);
    var email = $('signupEmail').value.trim();
    var pass = $('signupPass').value;
    var pass2 = $('signupPass2').value;
    var st = $('signupStatus');

    invalid($('signupName'), !name);
    invalid($('signupEmail'), !validEmail(email));
    invalid($('signupPass'), pass.length < 8);
    invalid($('signupPass2'), pass2 !== pass || !pass2);

    if (!name) { status(st, 'Please enter your full name.', 'error'); return; }
    if (!validEmail(email)) { status(st, 'Please enter a valid email address.', 'error'); return; }
    if (pass.length < 8) { status(st, 'Use at least 8 characters for your password.', 'error'); return; }
    if (pass !== pass2) { status(st, 'The two passwords do not match.', 'error'); return; }

    $('signupBtn').disabled = true;
    status(st, 'Creating your account...');
    sb.auth.signUp({
      email: email,
      password: pass,
      options: {
        data: { full_name: name },
        emailRedirectTo: accountUrl()
      }
    }).then(function (res) {
      $('signupBtn').disabled = false;
      if (res.error) { status(st, friendly(res.error), 'error'); return; }

      $('signupPass').value = '';
      $('signupPass2').value = '';

      if (res.data && res.data.session) {
        // Email confirmation is switched off: the new account is signed in.
        status(st, 'Account created. Welcome!', 'success');
        $('signupForm').reset();
        enter(res.data.session.user);
        return;
      }

      $('signupForm').reset();
      status(st, 'Account created. Check ' + email + ' for a confirmation link, then sign in here.', 'success');
      $('loginEmail').value = email;
      $('loginPass').focus();
    }, function () {
      $('signupBtn').disabled = false;
      status(st, 'Network problem. Please try again.', 'error');
    });
  });

  /* ---------- Log out ---------- */
  $('logoutBtn').addEventListener('click', function () {
    $('logoutBtn').disabled = true;
    sb.auth.signOut().then(function () {
      $('logoutBtn').disabled = false;
      signedOut();
    }, function () {
      $('logoutBtn').disabled = false;
      signedOut();
    });
  });

  /* ---------- Refresh enquiries ---------- */
  $('refreshBtn').addEventListener('click', function () {
    if (currentUser) loadEnquiries(currentUser);
  });

  /* ---------- Change password while signed in ---------- */
  $('passwordForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pass = $('newPassword').value;
    var pass2 = $('newPassword2').value;
    var st = $('passwordStatus');
    invalid($('newPassword'), pass.length < 8);
    invalid($('newPassword2'), pass2 !== pass || !pass2);
    if (pass.length < 8) { status(st, 'Use at least 8 characters for your new password.', 'error'); return; }
    if (pass !== pass2) { status(st, 'The two passwords do not match.', 'error'); return; }

    $('passwordBtn').disabled = true;
    status(st, 'Updating your password...');
    sb.auth.updateUser({ password: pass }).then(function (res) {
      $('passwordBtn').disabled = false;
      if (res.error) { status(st, friendly(res.error), 'error'); return; }
      $('passwordForm').reset();
      status(st, 'Password updated.', 'success');
    }, function () {
      $('passwordBtn').disabled = false;
      status(st, 'Network problem. Please try again.', 'error');
    });
  });

  /* ---------- Password recovery link ---------- */
  $('recoveryForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pass = $('recoveryPass').value;
    var pass2 = $('recoveryPass2').value;
    var st = $('recoveryStatus');
    invalid($('recoveryPass'), pass.length < 8);
    invalid($('recoveryPass2'), pass2 !== pass || !pass2);
    if (pass.length < 8) { status(st, 'Use at least 8 characters for your new password.', 'error'); return; }
    if (pass !== pass2) { status(st, 'The two passwords do not match.', 'error'); return; }

    $('recoveryBtn').disabled = true;
    status(st, 'Saving your new password...');
    sb.auth.updateUser({ password: pass }).then(function (res) {
      $('recoveryBtn').disabled = false;
      if (res.error) { status(st, friendly(res.error), 'error'); return; }
      $('recoveryForm').reset();
      window.EGS_RECOVERY = false;
      if (window.history && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname);
      if (res.data && res.data.user) enter(res.data.user);
      else show('auth');
    }, function () {
      $('recoveryBtn').disabled = false;
      status(st, 'Network problem. Please try again.', 'error');
    });
  });

  /* ---------- Auth state ---------- */
  sb.auth.onAuthStateChange(function (event, session) {
    if (event === 'PASSWORD_RECOVERY') {
      window.EGS_RECOVERY = true;
      show('recovery', true);
      return;
    }
    if (event === 'SIGNED_OUT') { signedOut(); return; }
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
      if (window.EGS_RECOVERY) {
        show('recovery', false);
        return;
      }
      if (session && session.user) enter(session.user);
    }
  });

  sb.auth.getSession().then(function (res) {
    var session = res.data && res.data.session;
    if (window.EGS_RECOVERY) {
      show('recovery', false);
    } else if (session && session.user) {
      enter(session.user);
    } else {
      show('auth', false);
    }
  }, function () {
    show('auth', false);
  });
})();
