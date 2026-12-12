# Nigar's Portfolio

A small, responsive portfolio for sharing Nigar's interests, projects, university memories, and ways to connect. The site uses a two-tone blue palette, subtle mathematical symbols along the page edges, and a shared navigation bar and GitHub footer.

**Live site:** [https://nigarc08.github.io/nigar27/](https://nigarc08.github.io/nigar27/)

## Pages

- `index.html` — Home introduction with Nigar's circular portrait and links to the About and Projects pages.
- `about.html` — Interests, a small photo, a compact skills card, personal introduction, and the interactive Logic Trail.
- `projects.html` — Portfolio website, Hour of Code and AI outreach, and robotics/digital logic work.
- `memories.html` — Notes on workshop, robotics, and portfolio milestones.
- `contact.html` — GitHub profile and repository links; no email address is published.

## Interactive details

The About page includes a three-question logic game. Start or reset it with the button, select answers by clicking or pressing `1`, `2`, or `3`, then follow the prompts to see your score. The Home profile and action buttons animate into view; motion is reduced when the visitor's operating system requests reduced motion.

## Images

The Home page uses the existing portrait at `images/image1.jpeg`. Keep that exact filename and extension, or update the image source in `index.html` to match another file you add to `images/`. `images/profile-placeholder.svg` is an unused illustrated fallback from an earlier version of the page.

The About page uses `images/image2.jpeg` for its compact sidebar photo.

The Projects page uses CSS illustrations rather than image files. Optional photos can be named `images/portfolio-website.jpg`, `images/hour-of-code.jpg`, and `images/ev3-artist-robot.jpg` when added.

## Structure

```text
info_p4/
├── about-runner.js
├── about.html
├── contact.html
├── css/
│   └── style.css
├── images/
│   ├── image1.jpeg
│   ├── image2.jpeg
│   └── profile-placeholder.svg
├── index.html
├── memories.html
├── projects.html
└── README.md
```

The site is static and can be hosted directly with GitHub Pages. No build step or dependency installation is required.