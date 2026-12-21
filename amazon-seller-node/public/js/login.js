const form = document.querySelector('#login');
const errorBox = document.querySelector('#error');
const button = form.querySelector('button');

const showError = (message) => {
  errorBox.textContent = message;
  errorBox.hidden = !message;
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { email, password } = Object.fromEntries(new FormData(form));
  if (!email.trim() || !password) {
    showError('Enter your email and password');
    form.elements[email.trim() ? 'password' : 'email'].focus();
    return;
  }

  showError('');
  button.disabled = true;
  button.textContent = 'Logging in…';
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (response.ok) {
      window.location.replace('/');
      return;
    }
    const body = await response.json().catch(() => ({}));
    showError(body.error || 'Could not log in. Try again');
  } catch {
    showError('The server is not responding. Check that it is running');
  }
  button.disabled = false;
  button.textContent = 'Log in';
});
