# BoardLens releases

Publish a GitHub release for each version with an important user-facing change, including fixes to recognition, move quality, stability, battery use or compatibility. Include smaller changes in the next release. Keep the existing version for documentation and test-only updates.

1. Check the Android version name and code, the diagnostics version and the changes since the latest release. Run the relevant regression tests. Build both APKs from the release commit.
2. Verify both APKs with apksigner and compare their certificate SHA-256 digests with the previous release. If the signing key is missing, stop before building with a replacement key. Keep signing material private.
3. Tag the tested source as vX.Y.Z and update the downloads branch with BoardLens-arm64.apk, BoardLens.apk, SHA256SUMS.txt and matching README links. Preserve previous tags.
4. Publish the GitHub release with concise changes since the previous release, links to both APKs and checksums pinned to the downloads commit, and a link to the tagged GPL source. State testing limitations.
5. Verify the public release and download both packages through its links. Check their hashes against the local builds.
