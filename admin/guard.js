// Runs before the page paints, so a signed-out visitor never sees the panel.
if (!localStorage.getItem('sdf_session_token')) {
  window.location.replace('index.html');
}
