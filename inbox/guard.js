// Runs before the inbox paints: a signed-out visitor goes to sign-in, and staff without inbox
// access (or who still have a temporary password) go to the admin panel.
(function () {
  if (!localStorage.getItem('sdf_session_token')) {
    window.location.replace('index.html');
    return;
  }
  try {
    const user = JSON.parse(localStorage.getItem('sdf_user') || '{}');
    if (user.must_change_password || (user.role !== 'admin' && user.permissions && !user.permissions.whatsapp)) {
      window.location.replace('admin.html');
    }
  } catch (e) {
    // A damaged saved profile is replaced when the inbox loads /me.
  }
})();
