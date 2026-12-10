# Alesis V49 / VI49 Browser Editor

Browser-based MIDI configuration editor for the Alesis V49 and VI49 keyboard controllers. Pick your model on the start screen.

- **V49:** reads the current config from the keyboard and writes it back.
- **VI49:** writes a program to one of 24 slots. The VI49 can't be read back yet, so you start from the default program or a file saved with *Save*. The protocol was reverse-engineered from the official editor with [`tools/vi49-sniffer`](tools/vi49-sniffer/README.md).

**Browser Support:** Chrome, Edge, Brave (Web MIDI API required)

## Development

### Setup

> Be aware that you need [bun](bun.com) [task](https://taskfile.dev/docs/installation) and [mise](https://mise.jdx.dev/installing-mise.html#recommended)

Use [mise](https://mise.jdx.dev/getting-started.html) to install all dependencies

```shell
mise install
```

OR install them manually with versions pinned in [.mise.toml](.mise.toml).

See

```shell
task
```

to list all available commands.

<br/>

## Development

Run the following command to setup the project on your system:

```shell
task dev
```
