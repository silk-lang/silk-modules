/* wasi-libc supplies _start and calls this adapter with Preview 1 arguments. */
extern int guest_main(int argc, char **argv);
int main(int argc, char **argv) {
  return guest_main(argc, argv);
}
