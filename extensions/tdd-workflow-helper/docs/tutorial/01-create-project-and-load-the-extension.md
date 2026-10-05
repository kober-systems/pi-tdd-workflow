# 1. Create the project and load the extension

[← Tutorial outline](README.md)

In a terminal, outside this package's checkout:

```sh
cargo new greeter
cd greeter
pi install -l /absolute/path/to/pi-tdd-workflow
```

Replace the absolute path with the path to your checkout of this repository. `-l` records the local package in this project's `.pi/settings.json`; omit it to install in your user settings instead. pi may ask you to trust project-local resources. Review what you install: extensions and project settings execute code with your permissions.

Start pi from the **`greeter` directory** after creating the settings in the next chapter. The extension looks for `.pi/project-test-settings.ts` relative to the active project directory, not relative to its installation directory.

Next: [Configure the project →](02-configure-the-project.md)
