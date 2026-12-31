// Early Riser is a small bakery: a price list, a sale, a card machine and an
// order book, on Go and Postgres. It is here to be taken into the future, so it
// keeps five date mistakes that real shops make. README.md lists them.
//
//	shop till     the card machine
//	shop          the shop
package main

import (
	"crypto/x509"
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:9000", "where the shop listens")
	space := flag.String("space", "shop", "which set of books to use")
	books := flag.String("books", "host=/var/run/postgresql dbname=bakery sslmode=disable", "the Postgres to keep them in")
	trust := flag.String("trust", "till.pem", "the card company's certificate")
	tillAddr := flag.String("till-addr", "127.0.0.1:9443", "where the card machine listens")
	flag.Parse()

	if flag.Arg(0) == "till" {
		card, err := NewCard()
		if err != nil {
			log.Fatal(err)
		}
		if err := os.WriteFile(*trust, card.Company(), 0o644); err != nil {
			log.Fatal(err)
		}
		server := &http.Server{Addr: *tillAddr, Handler: Till(), TLSConfig: card.TLS(), ErrorLog: log.New(os.Stderr, "till: ", 0)}
		log.Fatal(server.ListenAndServeTLS("", ""))
	}

	trusted := x509.NewCertPool()
	for tries := 0; ; tries++ {
		if public, err := os.ReadFile(*trust); err == nil && trusted.AppendCertsFromPEM(public) {
			break
		} else if tries > 40 {
			log.Fatal("the card machine has not been set up: ", err)
		}
		time.Sleep(250 * time.Millisecond)
	}
	shop, err := OpenShop(*books, *space, "https://"+*tillAddr, trusted)
	if err != nil {
		log.Fatal(err)
	}
	http.HandleFunc("GET /window", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("content-type", "application/json")
		view, err := shop.Window()
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]any{"now": time.Now().UTC(), "error": err.Error()})
			return
		}
		json.NewEncoder(w).Encode(view)
	})
	log.Printf("open on %s", *addr)
	log.Fatal(http.ListenAndServe(*addr, nil))
}
