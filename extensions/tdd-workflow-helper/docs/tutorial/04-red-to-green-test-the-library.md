# 4. Red → green: test the library

[← Tutorial outline](README.md) · [Next: test the CLI →](05-red-to-green-test-the-cli.md)

Ask pi to add `tests/greeting.rs` with a test for the public library function:

```rust
use greeter::greet;

#[test]
fn greets_a_name() {
    assert_eq!(greet("Ada"), "Hello, Ada!");
}
```

Or create the file yourself before continuing. Because `tests/` is guarded, an interactive pi session asks for confirmation before the agent writes the test. Approve it only if the proposed test matches what you want. The test is intentionally red: `src/lib.rs` and `greet` do not exist yet, so the automatic `cargo test` check fails to compile; later checks stay hidden.

Now ask pi to implement only that behavior in `src/lib.rs`:

```rust
pub fn greet(name: &str) -> String {
    format!("Hello, {name}!")
}
```

After the successful file write, the extension reruns `cargo test`. Once the library test passes, it proceeds to formatting and Clippy. If either fails, fix it and let the next edit trigger another check run. The initial `src/main.rs` still builds as the Cargo-generated hello-world binary.
