package main

import (
	"crypto/x509"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

const books = "host=/var/run/postgresql dbname=bakery sslmode=disable"

// visit opens a shop with its own books and its own card machine, and looks in the window.
func visit(t *testing.T) *Window {
	t.Helper()
	if _, err := os.Stat("/var/run/postgresql/.s.PGSQL.5432"); err != nil {
		t.Skip("this needs a local Postgres with a database called bakery")
	}
	card, err := NewCard()
	if err != nil {
		t.Fatal(err)
	}
	till := httptest.NewUnstartedServer(Till())
	till.TLS = card.TLS()
	till.StartTLS()
	t.Cleanup(till.Close)
	trusted := x509.NewCertPool()
	trusted.AppendCertsFromPEM(card.Company())

	space := fmt.Sprintf("test_%d", os.Getpid())
	// By name, because that is how a customer's card asks for it.
	shop, err := OpenShop(books, space, strings.Replace(till.URL, "127.0.0.1", "localhost", 1), trusted)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { shop.books.Exec("DROP SCHEMA " + space + " CASCADE"); shop.books.Close() })
	w, err := shop.Window()
	if err != nil {
		t.Fatal(err)
	}
	return w
}

func TestTheShopOpens(t *testing.T) { visit(t) }

func TestNothingIsFree(t *testing.T) {
	for _, l := range visit(t).Loaves {
		if l.Cents <= 0 {
			t.Errorf("%s costs %d cents", l.Name, l.Cents)
		}
	}
}

func TestTheSaleHasNotAlreadyEnded(t *testing.T) {
	if left := visit(t).SaleDaysLeft; left != nil && *left < 0 {
		t.Errorf("the board says the sale ends in %d days", *left)
	}
}

func TestItTakesCards(t *testing.T) {
	if c := visit(t).Cards; !c.OK {
		t.Error(c.Error)
	}
}

func TestItTakesOrders(t *testing.T) {
	if o := visit(t).Orders; !o.OK {
		t.Error(o.Error)
	}
}
