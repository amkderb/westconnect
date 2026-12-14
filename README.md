# WestConnect

A class board. Announcements, homework, match results, lost and found, in one place instead of a group chat scrollback.

Five static files. No build step, no server of your own, no app store.

## What it does

- Five boards: Announcements, Homework, Matches, Lost & found, General
- Post to the current board, up to 500 characters, with reactions, pins on your own posts, and delete on your own posts
- Search the board you are on
- Copy today as text: every post from today, formatted, one tap, ready to paste into the class group
- Your name is kept on the phone only
- Works with no internet at all in local mode

## Two modes

Local mode, the default: everything saves in the browser on that one phone. Good for trying it, useless for a class.

Live mode: fill in firebase-config.js and every phone that opens the site sees the same board, updating as people post.

## Going live, in order

1. console.firebase.google.com, create a project. The free Spark plan is enough for a class: around 20k writes and 50k reads a day.
2. In the project, add an app, choose Web, nickname it anything.
3. Copy the config values it shows into firebase-config.js.
4. Authentication, Sign-in method, enable Anonymous.
5. Firestore Database, create database, paste firestore.rules into Rules, publish.
6. Host the five files anywhere static: Firebase Hosting, Netlify, Vercel, or GitHub Pages.

The config in firebase-config.js is public by design, it is not a secret. firestore.rules is what actually protects the board: reads and writes need a signed-in phone, posts carry the writer's id, and only the writer can change or delete one.

## Deploying on Firebase Hosting

    npm install -g firebase-tools
    firebase login
    firebase init hosting
    firebase deploy

Public directory: the folder holding these files.

## Costs, honestly

One class of thirty, posting maybe fifty things a day, sits far inside the free tier. The cost that bites is reads, because every open phone re-reads a board when something changes, which is why each board is capped at the newest 120 posts.

## What is deliberately not here

- Direct messages. Private messaging turns this into a social platform with moderation duties, a different and much bigger job.
- Images. They need storage and a cleanup plan.
- Passwords. Anonymous auth plus a display name is enough for one class.
- Anything public. No directory, no profiles, nothing that leaves the class.

## Next, in order

1. A class code that gates the board, so it is not merely anyone with the link.
2. Report a post, and one trusted person who can remove it. Not optional once more than one class uses it.
3. Push notifications, which need Firebase Cloud Messaging and a service worker.
4. Images, with storage rules and a size cap.

## If you put this in front of a class

Say on the first screen that it is a class board, who runs it, and how to ask for a post to be taken down. The day something ugly gets posted, that sentence is the difference between it being your problem and it being a mystery.
