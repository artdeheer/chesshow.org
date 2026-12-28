// The search behind tools/build_crazy.py: finds absurd positions with a forced mate. White always gives mate here;
// the Python script turns half of the puzzles round. Compile: gcc -O3 -march=native -o crazy_search crazy_search.c
//
//   crazy_search find THEME...     hill climbing within a theme, one JSON line per puzzle found
//   crazy_search check             reads "N fen" lines; exhaustive: is it mate in exactly N, how many first moves do it, which
//   crazy_search perft             reads "depth fen" lines, to compare the move generator with python-chess
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>
typedef uint64_t u64;
enum { P, N, B, R, Q, K };
typedef struct { u64 p[2][6], o[2]; int ep, turn; } Pos;
typedef struct { uint8_t from, to, promo; } Move; // promo: 0 is none
#define BIT(s) (1ULL << (s))
#define LOW(b) __builtin_ctzll(b)
#define EACH(s, b) for (u64 b_ = (b); b_ && (s = LOW(b_), 1); b_ &= b_ - 1)

/* ---------- attacks ---------- */
static u64 KN[64], KG[64], PA[2][64], RAY[8][64], BTW[64][64];
static const int DR[8] = {1, 0, 1, 1, -1, 0, -1, -1}, DF[8] = {0, 1, 1, -1, 0, -1, -1, 1}; // the first four go up in square number
static void init(void) {
  for (int s = 0; s < 64; s++) {
    int r = s / 8, f = s % 8;
    for (int a = -2; a <= 2; a++) for (int b = -2; b <= 2; b++) {
      int x = r + a, y = f + b; if (x < 0 || y < 0 || x > 7 || y > 7 || (!a && !b)) continue;
      if (abs(a * b) == 2) KN[s] |= BIT(x * 8 + y);
      if (abs(a) < 2 && abs(b) < 2) KG[s] |= BIT(x * 8 + y);
    }
    for (int d = 0; d < 8; d++) for (int x = r + DR[d], y = f + DF[d], q = 0; x >= 0 && y >= 0 && x < 8 && y < 8; x += DR[d], y += DF[d], q++) { BTW[s][x * 8 + y] = RAY[d][s]; RAY[d][s] |= BIT(x * 8 + y); }
    for (int c = 0; c < 2; c++) { int x = r + (c ? -1 : 1); if (x >= 0 && x < 8) { if (f) PA[c][s] |= BIT(x * 8 + f - 1); if (f < 7) PA[c][s] |= BIT(x * 8 + f + 1); } }
  }
}
static inline u64 up(int d, int s, u64 occ) { u64 a = RAY[d][s], b = a & occ; return b ? a ^ RAY[d][LOW(b)] : a; }
static inline u64 down(int d, int s, u64 occ) { u64 a = RAY[d][s], b = a & occ; return b ? a ^ RAY[d][63 - __builtin_clzll(b)] : a; }
static inline u64 rook(int s, u64 o) { return up(0, s, o) | up(1, s, o) | down(4, s, o) | down(5, s, o); }
static inline u64 bishop(int s, u64 o) { return up(2, s, o) | up(3, s, o) | down(6, s, o) | down(7, s, o); }
static inline u64 attackers(const Pos *p, int s, int by, u64 occ) { // pieces of one side that attack a square
  const u64 *q = p->p[by];
  return (KN[s] & q[N]) | (KG[s] & q[K]) | (PA[!by][s] & q[P]) | (rook(s, occ) & (q[R] | q[Q])) | (bishop(s, occ) & (q[B] | q[Q]));
}
static inline int in_check(const Pos *p, int side) { return attackers(p, LOW(p->p[side][K]), !side, p->o[0] | p->o[1]) != 0; }

/* ---------- moves ---------- */
static inline int type_at(const Pos *p, int side, int s) { for (int t = 0; t < 6; t++) if (p->p[side][t] & BIT(s)) return t; return -1; }
static inline void make(Pos *p, Move m) {
  int c = p->turn, t = type_at(p, c, m.from); u64 f = BIT(m.from), to = BIT(m.to);
  p->p[c][t] ^= f; p->o[c] ^= f;
  if (p->o[!c] & to) { p->o[!c] ^= to; for (int x = 0; x < 6; x++) p->p[!c][x] &= ~to; }
  if (t == P && m.to == p->ep) { u64 v = BIT(m.to + (c ? 8 : -8)); p->p[!c][P] &= ~v; p->o[!c] &= ~v; }
  p->ep = t == P && abs(m.to - m.from) == 16 ? (m.to + m.from) / 2 : -1;
  p->p[c][m.promo ? m.promo : t] |= to; p->o[c] |= to; p->turn = !c;
}
static int gen(const Pos *p, Move *out) { // legal moves
  int c = p->turn, n = 0, s, t, k = LOW(p->p[c][K]); u64 occ = p->o[0] | p->o[1], own = p->o[c], him = p->o[!c];
  u64 chk = attackers(p, k, !c, occ), mask = ~0ULL, occk = occ ^ BIT(k);
  EACH(t, KG[k] & ~own) { if (!attackers(p, t, !c, occk)) out[n++] = (Move){k, t, 0}; }
  if (chk & (chk - 1)) return n;
  if (chk) mask = chk | BTW[k][LOW(chk)];
  u64 pinned = 0; // own pieces that are the only thing between a slider and the king
  EACH(s, ((rook(k, him) & (p->p[!c][R] | p->p[!c][Q])) | (bishop(k, him) & (p->p[!c][B] | p->p[!c][Q])))) { u64 b = BTW[k][s] & own; if (b && !(b & (b - 1))) pinned |= b; }
  for (int ty = N; ty <= Q; ty++) {
    u64 q = p->p[c][ty];
    while (q) {
      s = LOW(q); q &= q - 1;
      u64 a = ty == N ? KN[s] : ty == B ? bishop(s, occ) : ty == R ? rook(s, occ) : rook(s, occ) | bishop(s, occ);
      a &= ~own & mask;
      if (pinned & BIT(s)) { u64 l = 0; for (int d = 0; d < 8; d++) if (RAY[d][k] & BIT(s)) l = RAY[d][k]; a &= l; }
      EACH(t, a) out[n++] = (Move){s, t, 0};
    }
  }
  u64 q = p->p[c][P];
  while (q) {
    s = LOW(q); q &= q - 1;
    u64 a = PA[c][s] & him; int f = s + (c ? -8 : 8);
    if (!(occ & BIT(f))) { a |= BIT(f); if (s / 8 == (c ? 6 : 1) && !(occ & BIT(f + (c ? -8 : 8)))) a |= BIT(f + (c ? -8 : 8)); }
    a &= mask;
    if (pinned & BIT(s)) { u64 l = 0; for (int d = 0; d < 8; d++) if (RAY[d][k] & BIT(s)) l = RAY[d][k]; a &= l; }
    EACH(t, a) { if (t / 8 == 0 || t / 8 == 7) for (int x = Q; x >= N; x--) out[n++] = (Move){s, t, x}; else out[n++] = (Move){s, t, 0}; }
    if (p->ep >= 0 && PA[c][s] & BIT(p->ep)) { Pos g = *p; make(&g, (Move){s, p->ep, 0}); if (!in_check(&g, c)) out[n++] = (Move){s, p->ep, 0}; }
  }
  return n;
}
#define MAXM 1024 // up to 62 queens, so far more moves than in a real game

/* ---------- forced mate ---------- */
static u64 nodes, limit; static int out_of_time;
#define TT (1 << 21)
static u64 *tt;
static int remember = 1; // off while checking: then nothing depends on a hash
static inline u64 mix(u64 h, u64 x) { h ^= x; h ^= h >> 32; h *= 0xD6E8FEB86659FD93ULL; h ^= h >> 32; h *= 0xD6E8FEB86659FD93ULL; return h ^ (h >> 32); }
static u64 hash(const Pos *p, int n) { u64 h = 0x1234567 + n * 77 + p->turn * 1001 + (p->ep + 1) * 131071; for (int c = 0; c < 2; c++) for (int t = 0; t < 6; t++) h = mix(h, p->p[c][t]); return h; }
static int hist[2][64][64];
static inline void first(Move *m, int *v, int n, int i) { int b = i; for (int j = i + 1; j < n; j++) if (v[j] > v[b]) b = j; Move x = m[i]; m[i] = m[b]; m[b] = x; int y = v[i]; v[i] = v[b]; v[b] = y; }

static int mate(const Pos *p, int n);
static int no_way_out(const Pos *p, int n) { // the defender is to move: is it mate now, or within n whatever they do?
  Move m[MAXM]; int k = gen(p, m); if (!k) return in_check(p, p->turn);
  if (!n) return 0;
  int v[MAXM]; for (int i = 0; i < k; i++) v[i] = hist[1][m[i].from][m[i].to] + (p->o[!p->turn] & BIT(m[i].to) ? 1000 : 0);
  for (int i = 0; i < k; i++) {
    first(m, v, k, i); Pos g = *p; make(&g, m[i]);
    if (!mate(&g, n)) { if (!out_of_time && (hist[1][m[i].from][m[i].to] += n * n) > 1 << 20) for (int *a = &hist[1][0][0], j = 0; j < 4096; j++) a[j] /= 2; return 0; }
  }
  return 1;
}
static int mate(const Pos *p, int n) { // the attacker is to move: is there a forced mate within n?
  if (n <= 0) return 0;
  if (++nodes > limit) { out_of_time = 1; return 0; }
  u64 h = 0; if (n > 1 && remember) { h = hash(p, n); u64 e = tt[h & (TT - 1)]; if ((e | 1) == (h | 1)) return e & 1; }
  Move m[MAXM]; int k = gen(p, m), v[MAXM], yes = 0;
  for (int i = 0; i < k; i++) { Pos g = *p; make(&g, m[i]); v[i] = in_check(&g, g.turn) ? 100000 + hist[0][m[i].from][m[i].to] : hist[0][m[i].from][m[i].to]; }
  for (int i = 0; i < k && !yes; i++) {
    first(m, v, k, i); if (n == 1 && v[i] < 100000) break; // without check there's no mate in one
    Pos g = *p; make(&g, m[i]); yes = no_way_out(&g, n - 1);
    if (yes && hist[0][m[i].from][m[i].to] < 90000) hist[0][m[i].from][m[i].to] += n;
    if (out_of_time) return 0;
  }
  if (n > 1 && remember) tt[h & (TT - 1)] = (h & ~1ULL) | yes;
  return yes;
}
static int winners(const Pos *p, int n, Move *w, int max) { // all moves that force mate within n
  Move m[MAXM]; int k = gen(p, m), c = 0;
  for (int i = 0; i < k && c < max; i++) { Pos g = *p; make(&g, m[i]); if (no_way_out(&g, n - 1)) w[c++] = m[i]; if (out_of_time) return 0; }
  return c;
}

/* ---------- text ---------- */
static const char *PC = "PNBRQKpnbrqk";
static int parse(const char *s, Pos *p) {
  memset(p, 0, sizeof *p); p->ep = -1; int r = 7, f = 0;
  for (; *s && *s != ' '; s++) { if (*s == '/') { r--; f = 0; } else if (*s > '0' && *s < '9') f += *s - '0'; else { const char *q = strchr(PC, *s); if (!q) return 0; int i = q - PC; p->p[i / 6][i % 6] |= BIT(r * 8 + f); p->o[i / 6] |= BIT(r * 8 + f); f++; } }
  p->turn = s[1] == 'b'; return p->p[0][K] && p->p[1][K];
}
static void fen(const Pos *p, char *o) {
  for (int r = 7; r >= 0; r--) { int e = 0; for (int f = 0; f < 8; f++) { int s = r * 8 + f, c = p->o[0] & BIT(s) ? 0 : p->o[1] & BIT(s) ? 1 : -1; if (c < 0) { e++; continue; } if (e) *o++ = '0' + e; e = 0; *o++ = PC[c * 6 + type_at(p, c, s)]; } if (e) *o++ = '0' + e; if (r) *o++ = '/'; }
  strcpy(o, p->turn ? " b - - 0 1" : " w - - 0 1");
}
static char *uci(Move m, char *o) { sprintf(o, "%c%d%c%d%s", 'a' + m.from % 8, m.from / 8 + 1, 'a' + m.to % 8, m.to / 8 + 1, m.promo ? (char *[]){"", "n", "b", "r", "q"}[m.promo] : ""); return o; }

/* ---------- how good is a puzzle ---------- */
static u64 seed; static u64 rnd(void) { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return seed; }
static int below(int n) { return rnd() % n; }
static const int VAL[6] = {1, 3, 3, 5, 9, 0};
// A theme: how many of each piece, where they may stand, and what the solution should look like.
typedef struct {
  char name[32]; int lo[2][6], hi[2][6]; u64 where[2]; int full; // full: the second side fills all of its squares
  int nlo, nhi, quiet, kings, under, pawnmate, knightmate, promos, threat, sac, uphill;
  Pos fixed; int hasfixed; // pieces that never change
  u64 budget;
} Theme;
typedef struct { Move m[12]; int n; double score; int quiet, kings, under, promos, sac, last, took, movers; } Line;
static Line best_line; static Theme T;
// Follows the solution. Every move before the last must be the only one that keeps the mate in time; the defender may only
// choose from the moves that hold out longest, and we take the ones that give the nicest line.
static void walk(const Pos *p, int n, Line l) {
  if (out_of_time) return;
  Move w[8]; int c = winners(p, n, w, n > 1 ? 2 : 8); if (!c || (n > 1 && c > 1)) return;
  for (int i = 0; i < c; i++) {
    Line x = l; Pos g = *p; int t = type_at(p, 0, w[i].from), cap = p->o[1] & BIT(w[i].to) ? type_at(p, 1, w[i].to) : -1;
    make(&g, w[i]); x.m[x.n++] = w[i];
    int check = in_check(&g, 1); if (!check) x.quiet++; if (t == K) x.kings++; if (w[i].promo) x.promos++; if (w[i].promo && w[i].promo != Q) x.under++;
    if (cap >= 0) x.took += VAL[cap];
    for (int j = 0; j < x.n - 1; j += 2) if (x.m[j].to == w[i].from) x.movers--; // the same piece again
    x.movers++; x.last = w[i].promo ? w[i].promo : t;
    if (n == 1) {
      x.score = 100 * (x.n + 1) / 2 + 22 * x.quiet + 6 * x.sac - 5 * x.took + 8 * x.movers + (c == 1 ? 15 : 0) + (x.last == P ? 25 : x.last == N ? 15 : x.last == Q ? 0 : 6);
      x.score += T.quiet * 120 * (x.quiet > 0) + 90 * (x.kings < T.kings ? x.kings : T.kings) + T.under * 120 * (x.under > 0) + T.promos * 30 * x.promos + T.sac * 5 * x.sac;
      x.score += (T.pawnmate && x.last == P ? 90 : 0) + (T.knightmate && x.last == N ? 90 : 0);
      if (x.score > best_line.score) best_line = x;
      continue;
    }
    Move m[MAXM]; int k = gen(&g, m), tried = 0;
    for (int j = 0; j < k && tried < 24; j++) {
      Pos h = g; make(&h, m[j]); if (n > 2 && mate(&h, n - 2)) continue; // not the longest resistance
      Line y = x; if (g.o[0] & BIT(m[j].to)) y.sac += VAL[type_at(&g, 0, m[j].to)]; y.m[y.n++] = m[j]; tried++;
      walk(&h, n - 1, y); if (out_of_time) return;
    }
  }
}
static int threats(const Pos *p) { // how many ways the defender has to give mate if it were their turn
  Pos g = *p; g.turn = 1; g.ep = -1; if (in_check(&g, 0)) return 3; Move m[MAXM]; int k = gen(&g, m), c = 0;
  for (int i = 0; i < k; i++) { Pos h = g; make(&h, m[i]); Move r[MAXM]; if (in_check(&h, 0) && !gen(&h, r)) c++; } return c;
}
static int climbing; static long J, JO; static double judge_(const Pos *p);
static double judge(const Pos *p) { J++; double v = judge_(p); if (out_of_time) JO++; return v; }
static double judge_(const Pos *p) { // 0 without a forced mate; higher is longer, stricter and funnier
  if (in_check(p, 1)) return -1; best_line = (Line){.score = -1}; nodes = 0; limit = climbing ? T.budget : T.budget / 5; out_of_time = 0;
  int n = 1; while (n <= T.nhi && !mate(p, n)) { if (out_of_time) return -1; n++; } if (n > T.nhi) return 0;
  Move w[8]; int c = winners(p, n, w, 8); if (out_of_time) return -1;
  double base = 40 * n - 4 * c; // more than one solution: somewhere to start from
  if (c == 1) { walk(p, n, (Line){0}); if (out_of_time) return -1; if (best_line.score > 0) base = best_line.score + 40; }
  if (n == 1) { Move m[MAXM]; int k = gen(p, m), checks = 0; for (int i = 0; i < k; i++) { Pos g = *p; make(&g, m[i]); checks += in_check(&g, 1); } base += 3 * (checks > 40 ? 40 : checks); } // many checks, one mate
  int mat = 0; for (int t = 0; t < 5; t++) mat += VAL[t] * (__builtin_popcountll(p->p[1][t]) - __builtin_popcountll(p->p[0][t]));
  int th = threats(p); base += (mat > 60 ? 60 : mat) * .3 + (th > 6 ? 6 : th) * (T.threat ? 12 : 4); return base;
}
static int good(void) {
  Line *l = &best_line; int n = (l->n + 1) / 2;
  return l->score > 0 && n >= T.nlo && (!T.quiet || l->quiet) && l->kings >= T.kings && (!T.under || l->under) && (!T.pawnmate || l->last == P) && (!T.knightmate || l->last == N) && l->promos >= T.promos;
}

/* ---------- changing a position ---------- */
#define MIDDLE 0x00FFFFFFFFFFFF00ULL
static int count(const Pos *p, int c, int t) { return __builtin_popcountll(p->p[c][t] & ~T.fixed.p[c][t]); }
static int place(Pos *p, int c, int t) {
  u64 f = (t == K && !c ? ~0ULL : T.where[c]) & ~(p->o[0] | p->o[1]); if (t == P) f &= MIDDLE; if (!f) return 0;
  for (int i = below(__builtin_popcountll(f)); i--;) f &= f - 1; p->p[c][t] |= f & -f; p->o[c] |= f & -f; return 1;
}
static void take(Pos *p, int c, int t) { u64 f = p->p[c][t] & ~T.fixed.p[c][t]; if (!f) return; for (int i = below(__builtin_popcountll(f)); i--;) f &= f - 1; p->p[c][t] ^= f & -f; p->o[c] ^= f & -f; }
static int fill(Pos *p) { while (T.full && T.where[1] & ~(p->o[0] | p->o[1])) { int t = below(5); if (count(p, 1, t) >= T.hi[1][t]) continue; if (t == P && !(T.where[1] & ~(p->o[0] | p->o[1]) & MIDDLE)) continue; place(p, 1, t); } return 1; }
static int fresh(Pos *p) {
  *p = T.fixed; p->ep = -1; p->turn = 0;
  for (int c = 1; c >= 0; c--) for (int t = 5; t >= 0; t--) { int n = T.lo[c][t] + below(T.hi[c][t] - T.lo[c][t] + 1); if (T.full && c && t < 5) n = T.lo[c][t]; while (n--) if (!place(p, c, t)) return 0; }
  return fill(p);
}
static int change(Pos *p) {
  int c = below(5) < 2, t, x = below(10);
  if (x < 6 || (T.full && c)) { // move a piece, or swap two
    if (c && T.full) { // give two squares another piece
      int a, b; u64 o = p->o[1] & ~T.fixed.o[1]; for (int i = 0; i < 2; i++) { u64 f = o; for (int j = below(__builtin_popcountll(f)); j--;) f &= f - 1; if (i) b = LOW(f); else a = LOW(f); }
      int ta = type_at(p, 1, a), tb = type_at(p, 1, b); if (a == b) return 0;
      if (below(2) && ta != K) { int n = below(5); if (n == ta || count(p, 1, n) >= T.hi[1][n] || count(p, 1, ta) <= T.lo[1][ta] || (n == P && !(BIT(a) & MIDDLE))) return 0; p->p[1][ta] ^= BIT(a); p->p[1][n] ^= BIT(a); return 1; }
      if (ta == tb || (ta == P && !(BIT(b) & MIDDLE)) || (tb == P && !(BIT(a) & MIDDLE))) return 0;
      p->p[1][ta] ^= BIT(a) | BIT(b); p->p[1][tb] ^= BIT(a) | BIT(b); return 1;
    }
    t = below(6); if (!count(p, c, t)) return 0;
    if (t && below(2)) { // to a square it can reach from here, as if a move is taken back
      u64 f = p->p[c][t] & ~T.fixed.p[c][t], occ = p->o[0] | p->o[1]; for (int i = below(__builtin_popcountll(f)); i--;) f &= f - 1; int s = LOW(f);
      u64 a = t == N ? KN[s] : t == K ? KG[s] : (t != R ? bishop(s, occ) : 0) | (t != B ? rook(s, occ) : 0); a &= ~occ & (t == K && !c ? ~0ULL : T.where[c]); if (!a) return 0;
      for (int i = below(__builtin_popcountll(a)); i--;) a &= a - 1; p->p[c][t] ^= BIT(s) | (a & -a); p->o[c] ^= BIT(s) | (a & -a); return 1;
    }
    take(p, c, t); return place(p, c, t);
  }
  if (x < 8) { t = below(5); if (count(p, c, t) >= T.hi[c][t]) return 0; return place(p, c, t); }
  t = below(5); if (count(p, c, t) <= T.lo[c][t]) return 0; take(p, c, t);
  if (x == 9) { t = below(5); if (count(p, c, t) < T.hi[c][t]) return place(p, c, t); }
  return 1;
}

// For themes where a mate is too rare to find by chance: climb towards a position where every defence allows mate in one,
// by counting the defences that don't. Then take back a white move that isn't a capture.
static int escapes(const Pos *p) {
  if (in_check(p, 0) || (T.quiet && in_check(p, 1))) return 999;
  Move m[MAXM]; int k = gen(p, m), c = 0; if (!k) return 999;
  for (int i = 0; i < k; i++) { Pos g = *p; make(&g, m[i]); c += !mate(&g, 1); } return c;
}
static double uphill(Pos *p) {
  if (!fresh(p)) return 0; limit = ~0ULL; out_of_time = 0; p->turn = 1; int e = escapes(p);
  for (int i = 0; i < 4000 && e; i++) { Pos q = *p; if (!change(&q)) continue; int f = escapes(&q); if (f <= e || (f < 999 && f <= e + 1 && !below(20))) { *p = q; e = f; } }
  if (e) return 0;
  double best = 0; Pos top = *p; u64 occ = p->o[0] | p->o[1];
  for (int t = N; t <= K; t++) { u64 f = p->p[0][t] & ~T.fixed.p[0][t]; int s, to; while (f) { s = LOW(f); f &= f - 1;
    u64 a = (t == N ? KN[s] : t == K ? KG[s] : (t != R ? bishop(s, occ) : 0) | (t != B ? rook(s, occ) : 0)) & ~occ;
    EACH(to, a) { Pos q = *p; q.turn = 0; q.p[0][t] ^= BIT(s) | BIT(to); q.o[0] ^= BIT(s) | BIT(to); double v = judge(&q); if (v > best && (!T.quiet || best_line.quiet)) { best = v; top = q; } }
  } }
  *p = top; return best;
}

/* ---------- commands ---------- */
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
static void report(const Pos *p, double s, const Line *l) {
  char f[100], u[8]; fen(p, f); printf("{\"theme\":\"%s\",\"fen\":\"%s\",\"n\":%d,\"score\":%.0f,\"quiet\":%d,\"kings\":%d,\"under\":%d,\"sac\":%d,\"took\":%d,\"line\":\"", T.name, f, (l->n + 1) / 2, s, l->quiet, l->kings, l->under, l->sac, l->took);
  for (int i = 0; i < l->n; i++) printf("%s%s", i ? " " : "", uci(l->m[i], u)); printf("\"}\n"); fflush(stdout);
}
static void find(double seconds, int steps) {
  double end = now() + seconds;
  while (now() < end) {
    Pos p; double s = 0; int tries = 0; climbing = 0;
    do { if (T.uphill) s = uphill(&p); else if (fresh(&p)) s = judge(&p); } while (s <= 0 && ((++tries & 63 && !T.uphill) || now() < end)); if (s <= 0) return;
    Pos top = p; double ts = 0; Line tl = {0}; int still = 0; climbing = 1;
    judge(&p); if (good()) { ts = s; tl = best_line; }
    while (still++ < steps && now() < end) {
      Pos q = p; int ok = 1; for (int i = 1 + below(3); i-- && ok;) ok = change(&q); if (!ok) continue;
      double v = judge(&q); if (v <= 0) continue;
      if (v >= s - (below(12) ? 0 : below(30))) { if (v > s) still = 0; p = q; s = v; if (good() && v > ts) { ts = v; top = q; tl = best_line; } }
    }
    if (getenv("DBG")) { char f[100]; fen(&p, f); fprintf(stderr, "judged %ld timeouts %ld start tries %d s %.0f best %.0f %s\n", J, JO, tries, s, ts, f); }
    if (ts > 0) report(&top, ts, &tl);
  }
}
static u64 perft(const Pos *p, int d) { Move m[MAXM]; int k = gen(p, m); if (d == 1) return k; u64 s = 0; for (int i = 0; i < k; i++) { Pos g = *p; make(&g, m[i]); s += perft(&g, d - 1); } return s; }

int main(int argc, char **argv) {
  init(); tt = calloc(TT, sizeof *tt); char f[256], u[8]; int n; Pos p; const char *cmd = argc > 1 ? argv[1] : "";
  if (!strcmp(cmd, "perft")) { while (scanf("%d %255[^\n]", &n, f) == 2) if (parse(f, &p)) printf("%llu\n", (unsigned long long)perft(&p, n)); }
  else if (!strcmp(cmd, "check")) for (remember = 0; scanf("%d %255[^\n]", &n, f) == 2;) { // no limits here: every defence is searched
    if (!parse(f, &p)) return 1; if (p.turn) return 2; limit = ~0ULL; out_of_time = 0; int k = 0; while (++k < n && !mate(&p, k)); Move w[MAXM]; int c = winners(&p, k, w, MAXM);
    printf("%d %d", c ? k : 0, c); for (int i = 0; i < c; i++) printf(" %s", uci(w[i], u)); printf("\n"); fflush(stdout);
  }
  else if (!strcmp(cmd, "find")) { // name seconds seed steps budget fixedfen|- fullflag whereW whereB lo/hi for both sides, then the wishes
    int a = 2; snprintf(T.name, 32, "%s", argv[a++]); double sec = atof(argv[a++]); seed = strtoull(argv[a++], 0, 10) * 0x9E3779B97F4A7C15ULL | 1; int steps = atoi(argv[a++]); T.budget = strtoull(argv[a++], 0, 10);
    if (strcmp(argv[a], "-")) { parse(argv[a], &T.fixed); T.hasfixed = 1; } a++; T.full = atoi(argv[a++]); for (int c = 0; c < 2; c++) T.where[c] = strtoull(argv[a++], 0, 16);
    for (int c = 0; c < 2; c++) for (int t = 0; t < 6; t++) { T.lo[c][t] = atoi(argv[a++]); T.hi[c][t] = atoi(argv[a++]); }
    int *w[] = {&T.nlo, &T.nhi, &T.quiet, &T.kings, &T.under, &T.pawnmate, &T.knightmate, &T.promos, &T.threat, &T.sac, &T.uphill}; for (int i = 0; i < 11 && a < argc; i++) *w[i] = atoi(argv[a++]);
    find(sec, steps);
  }
  return 0;
}
