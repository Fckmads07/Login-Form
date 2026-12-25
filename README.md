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
- `auth.js`: browser-side accounts, session handling, and 3D vault animation controller

## Password handling

- PBKDF2-SHA-256, 600,000 rounds, a different random salt for each account. Accounts made before this change are upgraded at their next login.
- Five wrong passwords pause that account for 30 seconds.
- The same message for an unknown user and a wrong password.

All of this runs in the browser, so anyone using this browser can still edit or delete the data. A real site does these checks on a server.
