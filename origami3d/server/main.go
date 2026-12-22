// Общие схемы Little Folds: список, выложить свою, нравится. Схема — уровень share.js как есть; складывается ли она,
// проверяет игра, здесь только форма и размер. Входа нет: «нравится» считается по случайному номеру браузера.
//
//	GET  /schemes?sort=top|new&from=0  → { list: [{ id, at, likes, data }], more }
//	GET  /schemes/{id}                 → { id, at, likes, data }
//	POST /schemes                      уровень → { id }; та же схема второй раз — тот же id
//	POST /schemes/{id}/like            { who, on } → { likes }
package main

import (
	"bytes"
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"
)

const (
	maxBody  = 16 << 10 // журавлик из 15 шагов — 3 КБ
	maxSteps = 100
	maxSize  = 8 << 20 // всё вместе с «нравится», ~2700 журавликов; на 24 МБ процесс рос до 170 при потолке 128. ponytail: в памяти и одним файлом, станет тесно — SQLite
	page     = 24
	saveGap  = 2 * time.Second // пишем не чаще: сто «нравится» подряд — одна запись, а не сто
)

type scheme struct {
	ID    string          `json:"id"`
	At    int64           `json:"at"`
	Likes []string        `json:"likes"`
	Data  json.RawMessage `json:"data"`
}

type store struct {
	mu    sync.Mutex
	path  string
	list  []*scheme // по времени, новые в конце
	size  int
	dirty bool
}

func open(path string) (*store, error) {
	s := &store{path: path}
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
		for _, w := range x.Likes {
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

// card — схема для игры: кто нажал «нравится», наружу не идёт, только сколько
type card struct {
	ID    string          `json:"id"`
	At    int64           `json:"at"`
	Likes int             `json:"likes"`
	Data  json.RawMessage `json:"data"`
}

func (x *scheme) card() card { return card{x.ID, x.At, len(x.Likes), x.Data} }

func (s *store) getOne(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if x := s.find(r.PathValue("id")); x != nil {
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
	l := slices.Clone(s.list)
	slices.Reverse(l)
	if r.URL.Query().Get("sort") != "new" {
		slices.SortStableFunc(l, func(a, b *scheme) int { return cmp.Compare(len(b.Likes), len(a.Likes)) })
	}
	from = min(max(from, 0), len(l))
	to := min(from+page, len(l))
	out := make([]card, 0, page)
	for _, x := range l[from:to] {
		out = append(out, x.card())
	}
	reply(w, http.StatusOK, map[string]any{"list": out, "more": to < len(l)})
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
		strings.TrimSpace(d.Name) == "" || utf8.RuneCountInString(d.Name) > 40 || json.Compact(&raw, b) != nil {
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
		s.list = append(s.list, &scheme{ID: id, At: time.Now().UnixMilli(), Likes: []string{}, Data: raw.Bytes()})
		s.size += raw.Len()
		s.dirty = true
	}
	reply(w, http.StatusOK, map[string]string{"id": id})
}

func (s *store) like(w http.ResponseWriter, r *http.Request) {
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
	if x == nil {
		fail(w, http.StatusNotFound, "no such scheme")
		return
	}
	if i := slices.Index(x.Likes, d.Who); (i >= 0) != d.On {
		if d.On {
			if s.size+len(d.Who) > maxSize {
				fail(w, http.StatusInsufficientStorage, "full")
				return
			}
			x.Likes = append(x.Likes, d.Who)
			s.size += len(d.Who)
		} else {
			x.Likes = slices.Delete(x.Likes, i, i+1)
			s.size -= len(d.Who)
		}
		s.dirty = true
	}
	reply(w, http.StatusOK, map[string]int{"likes": len(x.Likes)})
}

// routes: игра на itch живёт на другом домене, поэтому CORS открыт всем; куки не используются
func (s *store) routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /schemes", s.getList)
	m.HandleFunc("GET /schemes/{id}", s.getOne)
	m.HandleFunc("POST /schemes", s.add)
	m.HandleFunc("POST /schemes/{id}/like", s.like)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Cache-Control", "no-store")
		m.ServeHTTP(w, r)
	})
}

func main() {
	addr, dir := cmp.Or(os.Getenv("ADDR"), "127.0.0.1:18096"), cmp.Or(os.Getenv("DATA"), "data")
	s, err := open(filepath.Join(dir, "schemes.json"))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("%s, схем: %d", addr, len(s.list))
	go func() {
		srv := &http.Server{Addr: addr, Handler: s.routes(), ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: time.Minute, MaxHeaderBytes: 16 << 10}
		log.Fatal(srv.ListenAndServe())
	}()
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
