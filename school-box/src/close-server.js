/* Stops a web server. Requests under way get a moment to finish; then every connection is closed. Without this, a browser's
   spare connection (opened early, never used) kept School Box waiting for up to a minute on Stop and on closing the app. */
export function closeServer(server, grace = 2000) {
  return new Promise(resolve => {
    const late = setTimeout(() => server.closeAllConnections(), grace);
    server.close(() => { clearTimeout(late); resolve(); });
    server.closeIdleConnections();
  });
}
