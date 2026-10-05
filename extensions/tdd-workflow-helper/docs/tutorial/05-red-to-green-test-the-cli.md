# 5. Red → green: test the CLI

[← Tutorial outline](README.md) · [Next: understand the safeguards →](06-understand-the-safeguards.md)

Add `tests/cli.rs` (approve the guarded edit if pi proposes it):

```rust
use std::process::Command;

#[test]
fn greets_the_name_from_the_command_line() {
    let output = Command::new(env!("CARGO_BIN_EXE_greeter"))
        .arg("Ada")
        .output()
        .expect("greeter should start");

    assert!(output.status.success());
    assert_eq!(String::from_utf8(output.stdout).unwrap(), "Hello, Ada!\n");
}
```

`CARGO_BIN_EXE_greeter` is provided by Cargo for integration tests; no CLI testing crate is needed. This test is red because Cargo's generated `main.rs` still prints `Hello, world!`.

Ask pi to update `src/main.rs` to use the library:

```rust
use std::env;

fn main() {
    let name = env::args()
        .nth(1)
        .expect("provide a name, for example: greeter Ada");
    println!("{}", greeter::greet(&name));
}
```

The next automatic run should pass the library and CLI tests, then formatting and lint. The CLI now prints `Hello, Ada!` for `greeter Ada`. The no-argument case is deliberately not specified by these tests; add another test before changing its behavior.
