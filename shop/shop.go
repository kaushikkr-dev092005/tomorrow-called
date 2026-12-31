package main

import (
	"crypto/tls"
	"crypto/x509"
	"database/sql"
	_ "embed"
	"fmt"
	"io"
	"math"
	"net/http"
	"time"

	"github.com/lib/pq"
)

//go:embed schema.sql
var schema string

// Shop is one bakery: its books, and the company that takes its card payments.
type Shop struct {
	books *sql.DB
	cards *http.Client
	till  string
}

// Loaf is one kind of bread, as it stands in the window.
type Loaf struct {
	Name  string `json:"name"`
	Shape string `json:"shape"`
	Cents int    `json:"cents"`
}

// Check says whether something works, and if not, what the computer said.
type Check struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

// Window is everything a customer can see from the street.
type Window struct {
	Now          time.Time `json:"now"`
	Loaves       []Loaf    `json:"loaves"`
	SaleDaysLeft *int      `json:"saleDaysLeft"`
	SoldLastYear int       `json:"soldLastYear"`
	Cards        Check     `json:"cards"`
	Orders       Check     `json:"orders"`
}

// OpenShop opens the books in a space of their own, so tests never touch the real ones.
func OpenShop(dsn, space, till string, trusted *x509.CertPool) (*Shop, error) {
	books, err := sql.Open("postgres", dsn+" search_path="+space)
	if err != nil {
		return nil, err
	}
	if _, err := books.Exec("CREATE SCHEMA IF NOT EXISTS " + pq.QuoteIdentifier(space)); err != nil {
		return nil, fmt.Errorf("opening the books: %w", err)
	}
	if _, err := books.Exec(schema); err != nil {
		return nil, fmt.Errorf("setting up the books: %w", err)
	}
	cards := &http.Client{
		Timeout: 3 * time.Second,
		// A new connection every time, as a card machine makes for each customer.
		Transport: &http.Transport{DisableKeepAlives: true, TLSClientConfig: &tls.Config{RootCAs: trusted}},
	}
	return &Shop{books: books, cards: cards, till: till}, nil
}

// Window looks at the shop from the street.
func (s *Shop) Window() (*Window, error) {
	w := &Window{Now: time.Now().UTC()}

	err := s.books.QueryRow(`
		SELECT coalesce(sum(loaves), 0) FROM sold
		WHERE day = make_date(extract(year FROM now())::int - 1, extract(month FROM now())::int, extract(day FROM now())::int)
	`).Scan(&w.SoldLastYear)
	if err != nil {
		return nil, fmt.Errorf("this day last year: %w", err)
	}

	rows, err := s.books.Query(`
		SELECT l.name, l.shape, coalesce(p.cents, 0)
		FROM loaves l
		LEFT JOIN prices p ON p.loaf = l.name AND now()::date BETWEEN p.valid_from AND p.valid_to
		ORDER BY l.shelf
	`)
	if err != nil {
		return nil, fmt.Errorf("the price list: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var l Loaf
		if err := rows.Scan(&l.Name, &l.Shape, &l.Cents); err != nil {
			return nil, err
		}
		w.Loaves = append(w.Loaves, l)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var ends time.Time
	switch err := s.books.QueryRow(`SELECT ends_on FROM offers WHERE name = 'New Year sale'`).Scan(&ends); err {
	case nil:
		left := int(math.Floor(time.Until(ends.AddDate(0, 0, 1)).Hours() / 24))
		w.SaleDaysLeft = &left
	case sql.ErrNoRows:
	default:
		return nil, fmt.Errorf("the sale: %w", err)
	}

	w.Cards = check(s.askTill())
	w.Orders = check(s.tryOrder())
	return w, nil
}

// askTill makes sure the card machine answers before a customer needs it.
func (s *Shop) askTill() error {
	res, err := s.cards.Get(s.till + "/ready")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	_, err = io.Copy(io.Discard, res.Body)
	return err
}

// tryOrder writes an order down and then rubs it out again.
func (s *Shop) tryOrder() error {
	tx, err := s.books.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	_, err = tx.Exec(`INSERT INTO orders (loaf, placed_at) VALUES ('Sourdough', extract(epoch FROM now()))`)
	return err
}

func check(err error) Check {
	if err != nil {
		return Check{Error: err.Error()}
	}
	return Check{OK: true}
}
