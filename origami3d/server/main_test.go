package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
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
