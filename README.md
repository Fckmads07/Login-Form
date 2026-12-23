# Login Form

School practice project: a login / register form in HTML, CSS and a little JavaScript, redesigned as a futuristic 3D vault door in deep plum, copper, light lavender and mint green.
The thick CSS 3D card tilts toward the pointer over depth-layered concentric lock rings that align as fields validate, scramble briefly on error, and swing open in `rotateY` upon login or registration (respecting `prefers-reduced-motion`).

It is a **front-end demo only**. There is no server: accounts and the session live in your own browser (`localStorage` / `sessionStorage`). Do not use a real password here.

## Pages

- `login.html`: log in, with "Remember Me"
- `register.html`: create an account (username, email, password)
- `home.html`: welcome page once logged in, with a Logout button

Open `login.html` in a browser to start.

## Files

- `login.css`: shared 3D vault styles and responsive layout
- `auth.js`: browser-side accounts, session handling (SHA-256 hash), and 3D vault animation controller
