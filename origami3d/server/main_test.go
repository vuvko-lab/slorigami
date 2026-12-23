package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestSchemes(t *testing.T) {
	path := filepath.Join(t.TempDir(), "schemes.json")
	s, err := open(path)
	if err != nil {
		t.Fatal(err)
	}
	call := func(method, url, body string, code int) map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		s.routes().ServeHTTP(w, httptest.NewRequest(method, url, strings.NewReader(body)))
		if w.Code != code {
			t.Fatalf("%s %s: %d, ждали %d: %s", method, url, w.Code, code, w.Body)
		}
		if w.Header().Get("Access-Control-Allow-Origin") != "*" {
			t.Fatal("нет CORS")
		}
		out := map[string]any{}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	level := func(name string) string {
		return fmt.Sprintf(`{"format":"shape-up-fold","v":1,"name":%q,"paper":"red","steps":[{"from":[0,1],"to":[0,-1]}]}`, name)
	}
	a := call("POST", "/schemes", level("Кит"), 200)["id"].(string)
	if again := call("POST", "/schemes", level("Кит"), 200)["id"]; again != a {
		t.Fatal("та же схема легла второй раз")
	}
	b := call("POST", "/schemes", level("Сова"), 200)["id"].(string)
	for _, bad := range []string{`{}`, `[]`, `не json`, level(""), level(strings.Repeat("я", 41)), `{"format":"shape-up-fold","name":"x","steps":[]}`} {
		call("POST", "/schemes", bad, http.StatusBadRequest)
	}
	call("POST", "/schemes", level(strings.Repeat("x", maxBody)), http.StatusRequestEntityTooLarge)
	like := func(id, who string, on bool) float64 {
		t.Helper()
		return call("POST", "/schemes/"+id+"/like", fmt.Sprintf(`{"who":%q,"on":%v}`, who, on), 200)["likes"].(float64)
	}
	if like(a, "browser-1", true) != 1 || like(a, "browser-1", true) != 1 || like(a, "browser-2", true) != 2 || like(a, "browser-2", false) != 1 || like(a, "browser-2", false) != 1 {
		t.Fatal("один браузер — одно «нравится», второй раз снимает")
	}
	call("POST", "/schemes/nope/like", `{"who":"browser-1","on":true}`, http.StatusNotFound)
	call("POST", "/schemes/"+a+"/like", `{"who":"x","on":true}`, http.StatusBadRequest)
	if err = s.save(); err != nil {
		t.Fatal(err)
	}
	size := s.size
	if s, err = open(path); err != nil { // перезапуск: всё на месте
		t.Fatal(err)
	}
	if s.size != size {
		t.Fatalf("размер после перезапуска %d, был %d", s.size, size)
	}
	first := func(sort string) string {
		l := call("GET", "/schemes?sort="+sort, "", 200)["list"].([]any)
		if len(l) != 2 {
			t.Fatalf("схем %d", len(l))
		}
		return l[0].(map[string]any)["id"].(string)
	}
	if first("top") != a || first("new") != b {
		t.Fatal("порядок: любимые и новые")
	}
	if x := call("GET", "/schemes/"+a, "", 200); x["likes"] != 1.0 || x["data"].(map[string]any)["name"] != "Кит" {
		t.Fatal("одна схема", x)
	}
	call("GET", "/schemes/nope", "", http.StatusNotFound)
	if l := call("GET", "/schemes?from=999", "", 200); len(l["list"].([]any)) != 0 || l["more"] != false {
		t.Fatal("за концом списка")
	}
	s.size = maxSize // места нет: новое не берём, старое работает
	call("POST", "/schemes", level("Лишняя"), http.StatusInsufficientStorage)
	call("POST", "/schemes/"+b+"/like", `{"who":"browser-9","on":true}`, http.StatusInsufficientStorage)
	call("POST", "/schemes", level("Кит"), http.StatusOK)
	if like(a, "browser-1", false) != 0 {
		t.Fatal("снять можно и когда места нет")
	}
}

func TestSpam(t *testing.T) {
	s, err := open(filepath.Join(t.TempDir(), "schemes.json"))
	if err != nil {
		t.Fatal(err)
	}
	call := func(method, url, ip, body string, code int) map[string]any {
		t.Helper()
		w, r := httptest.NewRecorder(), httptest.NewRequest(method, url, strings.NewReader(body))
		r.Header.Set("X-Real-IP", ip)
		s.routes().ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("%s %s %s: %d, ждали %d: %s", method, url, body, w.Code, code, w.Body)
		}
		out := map[string]any{}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	level := func(name string) string {
		return fmt.Sprintf(`{"format":"shape-up-fold","v":1,"name":%q,"paper":"red","steps":[{"from":[0,1],"to":[0,-1]},{"flip":true},{"op":"petal","from":[0,0]},{"ref":["crane",3,0,0]},{"open":[],"puff":{}}]}`, name)
	}
	ids := []string{} // по времени: f0…
	for i := range perHour {
		ids = append(ids, call("POST", "/schemes", "1.2.3.4", level(fmt.Sprint("f", i)), 200)["id"].(string))
	}
	call("POST", "/schemes", "1.2.3.4", level("ещё"), http.StatusTooManyRequests)
	call("POST", "/schemes", "1.2.3.4", level("f0"), 200) // своя же второй раз — не новая
	for i := range perHour {
		call("POST", "/schemes", fmt.Sprintf("2001:db8::%d", i+1), level(fmt.Sprint("six", i)), 200)
	}
	call("POST", "/schemes", "2001:db8::ffff", level("та же сеть"), http.StatusTooManyRequests)
	s.list = s.list[:6]
	now := time.Now()
	day := []time.Time{}
	for i := range perDay {
		day = append(day, now.Add(-time.Duration(i+61)*time.Minute))
	}
	slices.Reverse(day)
	s.added["9.9.9.9"] = day
	if s.quota("9.9.9.9", now) || !s.quota("9.9.9.9", now.Add(24*time.Hour)) || !s.quota("", now) {
		t.Fatal("суточный предел")
	}
	vote := func(i int, kind string, n int) {
		for k := range n {
			call("POST", "/schemes/"+ids[i]+"/"+kind, "", fmt.Sprintf(`{"who":"browser-%d","on":true}`, k), 200)
		}
	}
	vote(1, "like", 3)
	vote(0, "like", 1)
	vote(4, "dis", -sink)
	order := func(sort string) string {
		names := []string{}
		for _, x := range call("GET", "/schemes?sort="+sort, "", "", 200)["list"].([]any) {
			names = append(names, x.(map[string]any)["data"].(map[string]any)["name"].(string))
		}
		return strings.Join(names, " ")
	}
	if got := order("mix"); got != "f1 f5 f0 f3 f2 f4" {
		t.Fatal("любимые и новые через одну, потопленная последней:", got)
	}
	if x := call("POST", "/schemes/"+ids[1]+"/dis", "", `{"who":"browser-0","on":true}`, 200); x["likes"] != 2.0 || x["dis"] != 1.0 {
		t.Fatal("один голос: против снимает за", x)
	}
	if x := call("POST", "/schemes/"+ids[1]+"/dis", "", `{"who":"browser-0","on":false}`, 200); x["likes"] != 2.0 || x["dis"] != 0.0 {
		t.Fatal("голос снят", x)
	}
	mod := func(id string, off bool, site string) int {
		w, r := httptest.NewRecorder(), httptest.NewRequest("POST", "/"+id, strings.NewReader(fmt.Sprintf(`{"off":%v}`, off)))
		r.Header.Set("Sec-Fetch-Site", site)
		s.modRoutes().ServeHTTP(w, r)
		return w.Code
	}
	if mod(ids[1], true, "cross-site") != http.StatusForbidden || mod(ids[1], true, "same-origin") != 200 {
		t.Fatal("убрать можно только со своей страницы")
	}
	if got := order("mix"); strings.Contains(got, "f1") {
		t.Fatal("убранная видна:", got)
	}
	call("GET", "/schemes/"+ids[1], "", "", http.StatusNotFound)
	call("POST", "/schemes/"+ids[1]+"/like", "", `{"who":"browser-7","on":true}`, http.StatusNotFound)
	if err := s.save(); err != nil {
		t.Fatal(err)
	}
	if s, err = open(s.path); err != nil || strings.Contains(order("mix"), "f1") {
		t.Fatal("убранная вернулась после перезапуска", err)
	}
	if mod(ids[1], false, "same-origin") != 200 || !strings.Contains(order("mix"), "f1") {
		t.Fatal("возвращается")
	}
}
