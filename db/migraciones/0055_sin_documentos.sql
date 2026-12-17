-- Los enlaces a documentos del catálogo de MyInvestor (0054) podían ser de hace años: la ficha enlaza a fundinfo por ISIN.
alter table fondos.myinvestor drop column documentos;
