# Contributing

Bug reports and focused pull requests are welcome. Include your OS, Node.js version, command, expected result, and a minimal synthetic reproduction. Do not attach private datasets or sensitive filenames.

Run `npm test` and `npm run check` before submitting changes. No dependency installation is required. Add tests for behavioral changes, especially path handling and manifest validation. Keep the runtime dependency-free unless a dependency solves a clearly documented need.

Preserve version-1 manifest compatibility. A change that alters hashing scope or path semantics needs explicit compatibility discussion. Keep the English and Chinese usage instructions aligned.

For a security-sensitive issue, use GitHub's private vulnerability reporting if available; otherwise contact the maintainer through a contact method shown on their profile rather than posting sensitive details publicly.
