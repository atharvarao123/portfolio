// Browser build of Atharva Rao's CHIP-8 interpreter
// (atharvarao123/chip8/main.c). The browser supplies the bundled ROM, keypad,
// display and clock in place of SDL.
#include <stdint.h>

static uint8_t memory[4096];
static uint8_t fontset[80] = {
    0xF0, 0x90, 0x90, 0x90, 0xF0, // 0
    0x20, 0x60, 0x20, 0x20, 0x70, // 1
    0xF0, 0x10, 0xF0, 0x80, 0xF0, // 2
    0xF0, 0x10, 0xF0, 0x10, 0xF0, // 3
    0x90, 0x90, 0xF0, 0x10, 0x10, // 4
    0xF0, 0x80, 0xF0, 0x10, 0xF0, // 5
    0xF0, 0x80, 0xF0, 0x90, 0xF0, // 6
    0xF0, 0x10, 0x20, 0x40, 0x40, // 7
    0xF0, 0x90, 0xF0, 0x90, 0xF0, // 8
    0xF0, 0x90, 0xF0, 0x10, 0xF0, // 9
    0xF0, 0x90, 0xF0, 0x90, 0x90, // A
    0xE0, 0x90, 0xE0, 0x90, 0xE0, // B
    0xF0, 0x80, 0x80, 0x80, 0xF0, // C
    0xE0, 0x90, 0x90, 0x90, 0xE0, // D
    0xF0, 0x80, 0xF0, 0x80, 0xF0, // E
    0xF0, 0x80, 0xF0, 0x80, 0x80  // F
};

static uint16_t stack[16]; // LIFO
static uint8_t stack_pointer = 0;
static uint8_t delay_timer;
static uint8_t sound_timer;
static uint8_t display[64 * 32];
static uint16_t I;
static int pc = 0x200;
static uint8_t registers[16];
static uint8_t keypad[16] = {0};
static uint8_t saved[16]; // Snake uses Super-CHIP flags for the high score.
static int pending_key = -1;

static void load_fonts() {
  // seems to be standard to start from address 0x50
  for (int i = 0; i < 80; i++) {
    memory[0x50 + i] = fontset[i];
  }
}

static uint16_t fetch() {

  uint16_t final_instruction = (memory[pc] << 8) | (memory[pc + 1]);
  pc = pc + 2;
  return final_instruction;
}

static void clear_display(void) {
  for (int i = 0; i < 64 * 32; ++i)
    display[i] = 0;
}

static uint32_t seed = 97;
static uint8_t random_byte(void) {
  seed = seed * 1664525u + 1013904223u;
  return seed >> 24;
}

static void decode(uint16_t instruction) {

  uint16_t first_nibble = (instruction & 0xF000) >> 12;
  uint16_t second_nibble = (instruction & 0x0F00) >> 8;
  uint16_t third_nibble = (instruction & 0x00F0) >> 4;
  uint16_t fourth_nibble = (instruction & 0x000F);
  uint16_t second_byte = (instruction & 0x00FF);
  uint16_t mem_address = (instruction & 0x0FFF);

  switch (first_nibble) {
  case 1:
    pc = mem_address;
    break;
  case 0:
    if (fourth_nibble == 0) { // 00E0
      clear_display();
    } else if (fourth_nibble == 14) { // 00EE
      stack_pointer--;
      pc = stack[stack_pointer];

    } else {

      __builtin_trap();
    }
    break;
  case 2:
    stack[stack_pointer] = pc;
    stack_pointer++;
    pc = mem_address; // jump to the subroutine
    break;

  case 3:
    if (registers[second_nibble] == second_byte) { // 3XNN
      pc += 2;
    }
    break;
  case 4:
    if (registers[second_nibble] != second_byte) { // 4XNN
      pc += 2;
    }
    break;
  case 5:
    if (registers[second_nibble] == registers[third_nibble]) { // 5XY0
      pc += 2;
    }
    break;
  case 6:
    registers[second_nibble] = second_byte; // 6XNN
    break;
  case 7:
    registers[second_nibble] += second_byte; // 7XNN
    break;
  case 8:
    // Read both operands before updating VF: either one may itself be VF.
    uint8_t x = registers[second_nibble];
    uint8_t y_operand = registers[third_nibble];
    switch (fourth_nibble) {
    case 0:
      registers[second_nibble] = registers[third_nibble]; // 8XY0
      break;

    case 1:
      registers[second_nibble] =
          registers[second_nibble] | registers[third_nibble]; // 8XY1
      break;
    case 2:
      registers[second_nibble] =
          registers[second_nibble] & registers[third_nibble]; // 8XY2
      break;
    case 3:
      registers[second_nibble] =
          registers[second_nibble] ^ registers[third_nibble]; // 8XY3
      break;
    case 4:
      registers[second_nibble] = x + y_operand;
      registers[15] = x + y_operand > 255;
      break;
    case 5:
      registers[second_nibble] = x - y_operand;
      registers[15] = x >= y_operand;
      break;
    case 6:
      registers[second_nibble] = y_operand >> 1;
      registers[15] = y_operand & 1;
      break;
    case 7:
      registers[second_nibble] = y_operand - x;
      registers[15] = y_operand >= x;
      break;
    case 14:
      registers[second_nibble] = y_operand << 1;
      registers[15] = y_operand >> 7;
      break;
    default:
      break;
    }
    break;

  case 9:
    if (registers[second_nibble] != registers[third_nibble]) { // 9XY0
      pc += 2;
    }
    break;
  case 10:
    I = mem_address; // ANNN
    break;
  case 11:

    pc = mem_address + registers[0]; // BNNN
    break;

  case 12:
    uint8_t random_value = random_byte(); // CXNN
    registers[second_nibble] = random_value & second_byte;
    break;
  case 13:

    uint8_t x_start =
        registers[second_nibble] & 63; // this clips edge cases of sprites
    uint8_t y = registers[third_nibble] & 31;

    registers[15] = 0;

    for (int n = 0; n < fourth_nibble; n++) {
      uint8_t sprite_data = memory[I + n];
      uint8_t x = x_start; // reset every row

      for (int i = 0; i < 8; i++) {

        uint8_t bit = (sprite_data >> (7 - i) & 1);

        if (bit == 1) {
          if (display[y * 64 + x] == 1) {
            display[y * 64 + x] = 0;
            registers[15] = 1;
          } else {
            display[y * 64 + x] = 1;
          }
        }
        if (x == 63) {
          break;
        }
        x = x + 1;
      }
      if (y == 31) {
        break;
      }
      y = y + 1; // after one row move down one screen row basically
    }
    break;
  case 14:
    if (fourth_nibble == 14) { // EX9E
      if (keypad[registers[second_nibble]] == 1) {
        pc += 2;
      }
    } else { // EXA1
      if (keypad[registers[second_nibble]] != 1) {
        pc += 2;
      }
    }
    break;
  case 15:
    switch (fourth_nibble) {
    case 3: // FX33
      uint8_t temp = registers[second_nibble];
      uint8_t digit = 0;

      for (int i = 2; i >= 0; i--) {
        digit = temp % 10;
        memory[I + i] = digit;
        temp = temp / 10;
      }
      break;
    case 7: // FX07
      registers[second_nibble] = delay_timer;
      break;

    case 5:
      if (third_nibble == 5) { // FX55
        for (int n = 0; n <= second_nibble; n++) {
          memory[I + n] = registers[n];
        }
        I += second_nibble + 1;
      } else if (third_nibble == 6) { // FX65
        for (int n = 0; n <= second_nibble; n++) {
          registers[n] = memory[I + n];
        }
        I += second_nibble + 1;
      } else if (third_nibble == 7) { // FX75
        for (int n = 0; n <= second_nibble; n++)
          saved[n] = registers[n];
      } else if (third_nibble == 8) { // FX85
        for (int n = 0; n <= second_nibble; n++)
          registers[n] = saved[n];
      } else { // FX15
        delay_timer = registers[second_nibble];
      }
      break;

    case 8: // FX18
      sound_timer = registers[second_nibble];
      break;

    case 14: // FX1E
      I += registers[second_nibble];
      break;

    case 10: { // FX0A waits for a press and release, even across frames.
      if (pending_key < 0) {
        for (int i = 0; i < 16; i++) {
          if (keypad[i]) {
            pending_key = i;
            break;
          }
        }
      }
      if (pending_key >= 0 && !keypad[pending_key]) {
        registers[second_nibble] = pending_key;
        pending_key = -1;
      } else {
        pc = pc - 2;
      }
      break;
    }
    case 9: // FX29
      I = 0x50 + (registers[second_nibble] * 5);
      break;
    default:
      break;
    }
    break;

  default:
    break;
  }
}

#define EXPORT(name) __attribute__((export_name(#name)))

// Each ROM starts with a fresh WebAssembly instance.
EXPORT(init) uint8_t *init(void) {
  load_fonts();
  return memory + 0x200;
}

EXPORT(keys) uint8_t *keys(void) { return keypad; }
EXPORT(pixels) uint8_t *pixels(void) { return display; }
EXPORT(values) uint8_t *values(void) { return registers; }
EXPORT(address) int address(void) { return pc; }
EXPORT(index) int index_register(void) { return I; }
EXPORT(opcode) int opcode(void) { return (memory[pc] << 8) | memory[pc + 1]; }

EXPORT(run) void run(int cycles) {
  for (int i = 0; i < cycles; ++i) {
    int previous = pc;
    decode(fetch());
    if (pc == previous) break; // Idle loop or waiting for a key.
  }
}

EXPORT(tick) void tick(void) {
  if (delay_timer) --delay_timer;
  if (sound_timer) --sound_timer;
}
