# Public preview

The preview uses the actual web views and a separate in-memory sample backend. The generated static site excludes the WebKitGTK message handler, native code and local files. The desktop build never loads these fixtures or the website.

```sh
python3 preview/build.py
# Open build/site/index.html in a browser or run the Playwright checks.
python3 tests/preview.py
```

To refresh publication images with synthetic data, run `python3 tests/preview.py --media` and then `python3 preview/build.py` to include the updated link preview. Only the files inside `build/site/` belong on the Pages branch. Check the screenshots before publishing. Use `python3 tests/preview.py --public` to verify the live demo.
