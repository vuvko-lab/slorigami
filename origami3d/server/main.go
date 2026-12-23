// Общие схемы Slorigami: список, выложить свою, «нравится» и «не нравится». Схема — уровень share.js как есть; складывается
// ли она, проверяет игра, здесь только форма и размер. Входа нет: голос считается по случайному номеру браузера.
//
//	GET  /schemes?sort=mix|top|new&from=0  → { list: [{ id, at, likes, dis, data }], more }; mix — любимые и новые через одну
//	GET  /schemes/{id}                     → { id, at, likes, dis, data }
//	POST /schemes                          уровень → { id }; та же схема второй раз — тот же id
//	POST /schemes/{id}/like, …/dis         { who, on } → { likes, dis }; у браузера один голос: либо за, либо против
//
// Выложить можно что угодно и сразу. От ботов: с одного адреса — perHour и perDay новых схем (429); набравшие sink против — в конец списка.
// Модерация (mod.html): отдельный порт MOD, снаружи — только под паролем nginx. Не задан — её нет.
//
//	GET  /      страница
//	GET  /list  → [{ …, off }] все, и убранные
//	POST /{id}  { off } убрать или вернуть; убранную нельзя выложить заново
package main

import (
	"bytes"
	"cmp"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	maxBody  = 16 << 10 // журавлик из 15 шагов — 3 КБ
	maxSteps = 100
	maxSize  = 8 << 20 // всё вместе с «нравится», ~2700 журавликов; на 24 МБ процесс рос до 170 при потолке 128. ponytail: в памяти и одним файлом, станет тесно — SQLite
	page     = 24
	saveGap  = 2 * time.Second // пишем не чаще: сто «нравится» подряд — одна запись, а не сто
	perHour  = 30
	perDay   = 100
	sink     = -3 // «нравится» минус «не нравится»
)

type scheme struct {
	ID    string          `json:"id"`
	At    int64           `json:"at"`
	Likes []string        `json:"likes"`
	Dis   []string        `json:"dis,omitempty"`
	Off   bool            `json:"off,omitempty"` // убрана модератором
	Data  json.RawMessage `json:"data"`
}

func (x *scheme) score() int { return len(x.Likes) - len(x.Dis) }

type store struct {
	mu    sync.Mutex
	path  string
	list  []*scheme // по времени, новые в конце
	size  int
	dirty bool
	added map[string][]time.Time // адрес → когда выкладывал за сутки; только в памяти
}

func open(path string) (*store, error) {
	s := &store{path: path, added: map[string][]time.Time{}}
	b, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	err = json.Unmarshal(b, &s.list)
	for _, x := range s.list {
		s.size += len(x.Data)
		for _, w := range slices.Concat(x.Likes, x.Dis) {
			s.size += len(w)
		}
	}
	return s, err
}

// save пишет рядом и переименовывает: обрыв посреди записи не портит файл. На диск — без замка, запросы не ждут.
func (s *store) save() error {
	s.mu.Lock()
	if !s.dirty {
		s.mu.Unlock()
		return nil
	}
	b, err := json.Marshal(s.list)
	s.dirty = false
	s.mu.Unlock()
	if err != nil {
		return err
	}
	if err := os.WriteFile(s.path+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(s.path+".tmp", s.path)
}

func (s *store) find(id string) *scheme {
	for _, x := range s.list {
		if x.ID == id {
			return x
		}
	}
	return nil
}

// card — схема для игры: кто голосовал, наружу не идёт, только сколько
type card struct {
	ID    string          `json:"id"`
	At    int64           `json:"at"`
	Likes int             `json:"likes"`
	Dis   int             `json:"dis"`
	Off   bool            `json:"off,omitempty"`
	Data  json.RawMessage `json:"data"`
}

func (x *scheme) card() card { return card{x.ID, x.At, len(x.Likes), len(x.Dis), x.Off, x.Data} }

// mix — любимая, новая, любимая, новая… без повторов; потопленные — после всех. l — новые первыми
func mix(l []*scheme) []*scheme {
	top := slices.Clone(l)
	slices.SortStableFunc(top, func(a, b *scheme) int { return cmp.Compare(b.score(), a.score()) })
	out, seen := make([]*scheme, 0, len(l)), make(map[*scheme]bool, len(l))
	next := func(q []*scheme) []*scheme { // первая из очереди, которой ещё не было
		for len(q) > 0 {
			x := q[0]
			q = q[1:]
			if !seen[x] && x.score() > sink {
				seen[x] = true
				out = append(out, x)
				break
			}
		}
		return q
	}
	for a, b := top, l; len(a)+len(b) > 0; {
		a = next(a)
		b = next(b)
	}
	for _, x := range top {
		if !seen[x] {
			out = append(out, x)
		}
	}
	return out
}

func (s *store) getOne(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if x := s.find(r.PathValue("id")); x != nil && !x.Off {
		reply(w, http.StatusOK, x.card())
		return
	}
	fail(w, http.StatusNotFound, "no such scheme")
}

func reply(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	reply(w, code, map[string]string{"error": msg})
}

func (s *store) getList(w http.ResponseWriter, r *http.Request) {
	from, _ := strconv.Atoi(r.URL.Query().Get("from"))
	s.mu.Lock()
	defer s.mu.Unlock()
	l := slices.DeleteFunc(slices.Clone(s.list), func(x *scheme) bool { return x.Off })
	slices.Reverse(l)
	switch r.URL.Query().Get("sort") {
	case "new":
	case "mix":
		l = mix(l)
	default:
		slices.SortStableFunc(l, func(a, b *scheme) int { return cmp.Compare(b.score(), a.score()) })
	}
	from = min(max(from, 0), len(l))
	to := min(from+page, len(l))
	out := make([]card, 0, page)
	for _, x := range l[from:to] {
		out = append(out, x.card())
	}
	reply(w, http.StatusOK, map[string]any{"list": out, "more": to < len(l)})
}

// quota: можно ли с этого адреса выложить ещё. Адрес ставит nginx (X-Real-IP); нет его — не считаем, иначе все сошли бы за одного
func (s *store) quota(ip string, now time.Time) bool {
	if len(s.added) > 4096 { // забыть тех, кто был больше суток назад
		for k, v := range s.added {
			if now.Sub(v[len(v)-1]) > 24*time.Hour {
				delete(s.added, k)
			}
		}
	}
	hour := 0
	day := slices.DeleteFunc(s.added[ip], func(t time.Time) bool { return now.Sub(t) > 24*time.Hour })
	for _, t := range day {
		if now.Sub(t) < time.Hour {
			hour++
		}
	}
	if ip != "" && len(day) > 0 {
		s.added[ip] = day
	}
	return ip == "" || hour < perHour && len(day) < perDay
}

// address: у IPv6 дом получает целую сеть /64 — считаем её за один адрес
func address(r *http.Request) string {
	a, err := netip.ParseAddr(r.Header.Get("X-Real-IP"))
	if err != nil {
		return ""
	}
	if a = a.Unmap(); a.Is6() {
		p, _ := a.Prefix(64)
		return p.String()
	}
	return a.String()
}

func (s *store) add(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		fail(w, http.StatusRequestEntityTooLarge, "too big")
		return
	}
	var d struct {
		Format string            `json:"format"`
		Name   string            `json:"name"`
		Steps  []json.RawMessage `json:"steps"`
	}
	var raw bytes.Buffer
	if json.Unmarshal(b, &d) != nil || d.Format != "shape-up-fold" || len(d.Steps) == 0 || len(d.Steps) > maxSteps ||
		strings.TrimSpace(d.Name) == "" || utf8.RuneCountInString(d.Name) > 40 || strings.ContainsFunc(d.Name, unicode.IsControl) || json.Compact(&raw, b) != nil {
		fail(w, http.StatusBadRequest, "not a level")
		return
	}
	sum := sha256.Sum256(raw.Bytes())
	id := hex.EncodeToString(sum[:6])
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.find(id) == nil {
		if s.size+raw.Len() > maxSize {
			fail(w, http.StatusInsufficientStorage, "full")
			return
		}
		ip, now := address(r), time.Now()
		if !s.quota(ip, now) {
			fail(w, http.StatusTooManyRequests, "too many")
			return
		}
		if ip != "" {
			s.added[ip] = append(s.added[ip], now)
		}
		s.list = append(s.list, &scheme{ID: id, At: now.UnixMilli(), Likes: []string{}, Data: raw.Bytes()})
		s.size += raw.Len()
		s.dirty = true
	}
	reply(w, http.StatusOK, map[string]string{"id": id})
}

// vote: «нравится» или «не нравится»; одно снимает другое
func (s *store) vote(dis bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var d struct {
			Who string `json:"who"`
			On  bool   `json:"on"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&d) != nil || len(d.Who) < 8 || len(d.Who) > 64 {
			fail(w, http.StatusBadRequest, "who?")
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		x := s.find(r.PathValue("id"))
		if x == nil || x.Off {
			fail(w, http.StatusNotFound, "no such scheme")
			return
		}
		to, other := &x.Likes, &x.Dis
		if dis {
			to, other = other, to
		}
		drop := func(l *[]string) {
			if i := slices.Index(*l, d.Who); i >= 0 {
				*l = slices.Delete(*l, i, i+1)
				s.size -= len(d.Who)
				s.dirty = true
			}
		}
		if !d.On {
			drop(to)
		} else if !slices.Contains(*to, d.Who) {
			if s.size+len(d.Who) > maxSize {
				fail(w, http.StatusInsufficientStorage, "full")
				return
			}
			drop(other)
			*to = append(*to, d.Who)
			s.size += len(d.Who)
			s.dirty = true
		}
		reply(w, http.StatusOK, map[string]int{"likes": len(x.Likes), "dis": len(x.Dis)})
	}
}

// routes: игра на itch живёт на другом домене, поэтому CORS открыт всем; куки не используются
func (s *store) routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /schemes", s.getList)
	m.HandleFunc("GET /schemes/{id}", s.getOne)
	m.HandleFunc("POST /schemes", s.add)
	m.HandleFunc("POST /schemes/{id}/like", s.vote(false))
	m.HandleFunc("POST /schemes/{id}/dis", s.vote(true))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Cache-Control", "no-store")
		m.ServeHTTP(w, r)
	})
}

//go:embed mod.html
var modPage []byte

// modRoutes — модерация. Пароль браузер шлёт сам, поэтому чужим сайтам нажимать за нас нельзя (CrossOriginProtection)
func (s *store) modRoutes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(modPage)
	})
	m.HandleFunc("GET /list", func(w http.ResponseWriter, _ *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		out := make([]card, 0, len(s.list))
		for _, x := range s.list {
			out = append(out, x.card())
		}
		reply(w, http.StatusOK, out)
	})
	m.HandleFunc("POST /{id}", func(w http.ResponseWriter, r *http.Request) {
		var d struct {
			Off bool `json:"off"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&d) != nil {
			fail(w, http.StatusBadRequest, "off?")
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		x := s.find(r.PathValue("id"))
		if x == nil {
			fail(w, http.StatusNotFound, "no such scheme")
			return
		}
		x.Off, s.dirty = d.Off, true
		reply(w, http.StatusOK, x.card())
	})
	return http.NewCrossOriginProtection().Handler(m)
}

func serve(addr string, h http.Handler) {
	srv := &http.Server{Addr: addr, Handler: h, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: time.Minute, MaxHeaderBytes: 16 << 10}
	log.Fatal(srv.ListenAndServe())
}

func main() {
	addr, dir := cmp.Or(os.Getenv("ADDR"), "127.0.0.1:18096"), cmp.Or(os.Getenv("DATA"), "data")
	s, err := open(filepath.Join(dir, "schemes.json"))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("%s, схем: %d", addr, len(s.list))
	go serve(addr, s.routes())
	if mod := os.Getenv("MOD"); mod != "" {
		go serve(mod, s.modRoutes())
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	for tick := time.Tick(saveGap); ; {
		var end bool
		select {
		case <-tick:
		case <-stop:
			end = true
		}
		if err := s.save(); err != nil {
			log.Print("save: ", err)
			s.mu.Lock()
			s.dirty = true // диск вернётся — допишем
			s.mu.Unlock()
		}
		if end {
			return
		}
	}
}
